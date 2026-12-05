import "server-only";
import type { CoopSettings, DeviceConfig } from "@/lib/settings/schema";
import type { CoopEvent, DeviceStatus, EventQuery, IntegrationStatus, SystemSnapshot } from "@/lib/domain/types";
import { batteryLevel, computeHealth } from "@/lib/domain/health";
import { filterEvents, sortNewestFirst } from "@/lib/domain/events";
import { DAY } from "@/lib/domain/time";
import { cached } from "@/lib/server/cache";
import type { ServerEnv } from "@/lib/server/env";
import { getHomeAssistantClient, HomeAssistantError, type HaState, type HomeAssistantClient } from "../home-assistant/client";
import {
  haBatteryPercent,
  haConnectivity,
  haContact,
  haEventsFromHistory,
  haLastMotion,
  haLastSeen,
  indexHistory,
} from "../home-assistant/adapter";
import { FrigateError, getFrigateClient, type FrigateCameraStats, type FrigateClient, type FrigateConfig } from "../frigate/client";
import { FRIGATE_EVENT_PREFIX, frigateCameraReading, frigateEventToCoop } from "../frigate/adapter";
import { integrationStatuses, probeIntegrations, track } from "../integrations";
import { ProviderError, type CoopProvider, type MediaResult } from "../types";

interface HaSnapshot {
  states: Map<string, HaState>;
  errors: Map<string, string>;
}

interface FrigateSnapshot {
  stats: Record<string, FrigateCameraStats>;
  config: FrigateConfig | null;
}

type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };

async function settle<T>(p: Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await p };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

/**
 * Live provider: sensors from Home Assistant, cameras from Frigate.
 * Read-only: issues GET requests only (plus Frigate's login when auth is configured).
 */
export class LiveProvider implements CoopProvider {
  readonly mode = "live" as const;
  private readonly ha: HomeAssistantClient | null;
  private readonly frigate: FrigateClient | null;

  constructor(
    private readonly settings: CoopSettings,
    private readonly env: ServerEnv,
  ) {
    this.ha =
      env.homeAssistant && settings.integrations.homeAssistant.enabled
        ? getHomeAssistantClient(env.homeAssistant, env.requestTimeoutMs)
        : null;
    this.frigate =
      env.frigate && settings.integrations.frigate.enabled ? getFrigateClient(env.frigate, env.requestTimeoutMs) : null;
  }

  private get devices(): DeviceConfig[] {
    return this.settings.devices.filter((d) => d.enabled);
  }

  private haMissingReason(): string {
    if (!this.env.homeAssistant) return "Home Assistant not configured (HOME_ASSISTANT_URL / HOME_ASSISTANT_TOKEN)";
    return "Home Assistant integration is disabled in Settings";
  }

  private frigateMissingReason(): string {
    if (!this.env.frigate) return "Frigate not configured (FRIGATE_URL)";
    return "Frigate integration is disabled in Settings";
  }

  // ---- Home Assistant -----------------------------------------------------

  private haEntityIds(): string[] {
    const ids = new Set<string>();
    for (const d of this.devices) {
      if (d.kind === "camera") continue;
      if (d.homeAssistant.stateEntityId) ids.add(d.homeAssistant.stateEntityId);
      if (d.homeAssistant.batteryEntityId) ids.add(d.homeAssistant.batteryEntityId);
    }
    return [...ids].sort();
  }

  private haStates(): Promise<HaSnapshot> {
    const client = this.ha!;
    const ids = this.haEntityIds();
    return cached(`ha:states:${client.baseUrl}:${ids.join(",")}`, 2000, () =>
      track("home_assistant", async () => {
        if (!ids.length) {
          await client.ping();
          return { states: new Map(), errors: new Map() };
        }
        const results = await Promise.allSettled(ids.map((id) => client.state(id)));
        const states = new Map<string, HaState>();
        const errors = new Map<string, string>();
        results.forEach((r, i) => {
          if (r.status === "fulfilled") states.set(ids[i], r.value);
          else {
            const e = r.reason as HomeAssistantError;
            errors.set(ids[i], e.kind === "not_found" ? `Entity ${ids[i]} not found in Home Assistant` : e.message);
          }
        });
        // If nothing came back and the failures were not "entity missing", the server itself is the problem.
        const fatal = results.find(
          (r) => r.status === "rejected" && (r.reason as HomeAssistantError).kind !== "not_found",
        ) as PromiseRejectedResult | undefined;
        if (!states.size && fatal) throw fatal.reason;
        return { states, errors };
      }),
    );
  }

  private haMotionHistory(entityIds: string[]) {
    const client = this.ha!;
    return cached(`ha:motion:${client.baseUrl}:${entityIds.join(",")}`, 30_000, async () => {
      const now = Date.now();
      return indexHistory(await client.history(entityIds, new Date(now - 7 * DAY), new Date(now)));
    });
  }

  // ---- Frigate ------------------------------------------------------------

  private frigateSnapshot(): Promise<FrigateSnapshot> {
    const client = this.frigate!;
    return cached(`frigate:snapshot:${client.baseUrl}`, 2000, () =>
      track("frigate", async () => {
        const [stats, config] = await Promise.all([
          client.stats(),
          cached(`frigate:config:${client.baseUrl}`, 60_000, () => client.config()).catch(() => null),
        ]);
        return { stats, config };
      }),
    );
  }

  private camera(id: string): { device: DeviceConfig; cameraName: string; client: FrigateClient } {
    const device = this.devices.find((d) => d.id === id);
    if (!device) throw new ProviderError(404, `Unknown device "${id}"`);
    if (device.kind !== "camera") throw new ProviderError(400, `${device.name} is not a camera`);
    if (!this.frigate) throw new ProviderError(503, this.frigateMissingReason());
    if (!device.frigate.cameraName) throw new ProviderError(409, `${device.name} has no Frigate camera name mapped`);
    return { device, cameraName: device.frigate.cameraName, client: this.frigate };
  }

  // ---- Provider contract --------------------------------------------------

  async getSnapshot(): Promise<SystemSnapshot> {
    const now = Date.now();
    const devices = this.devices;
    const motionEntities = devices
      .filter((d) => d.kind === "motion_sensor" && d.homeAssistant.stateEntityId)
      .map((d) => d.homeAssistant.stateEntityId)
      .sort();

    const [ha, frigate, motionHistory, recent] = await Promise.all([
      this.ha ? settle(this.haStates()) : null,
      this.frigate ? settle(this.frigateSnapshot()) : null,
      this.ha && motionEntities.length ? settle(this.haMotionHistory(motionEntities)) : null,
      this.getEvents({ from: new Date(now - DAY), to: new Date(now) }),
    ]);

    const statuses: DeviceStatus[] = devices.map((device) => {
      const base: DeviceStatus = { device, connectivity: "unknown", lastSeenAt: null, battery: null, source: "none" };

      if (device.kind === "camera") {
        if (!frigate) return { ...base, problem: this.frigateMissingReason() };
        const name = device.frigate.cameraName;
        if (!name) return { ...base, problem: "No Frigate camera name mapped" };
        if (!frigate.ok) return { ...base, source: "frigate", problem: `Frigate unreachable: ${frigate.error}` };
        const stats = frigate.value.stats[name];
        if (!stats) return { ...base, source: "frigate", problem: `Camera "${name}" not found in Frigate` };
        const { online, reading } = frigateCameraReading(stats, frigate.value.config, name, now);
        return {
          ...base,
          source: "frigate",
          connectivity: online ? "online" : "offline",
          lastSeenAt: reading.lastFrameAt,
          camera: reading,
        };
      }

      if (!ha) return { ...base, problem: this.haMissingReason() };
      const entity = device.homeAssistant.stateEntityId;
      if (!entity) {
        if (device.kind === "hub") return { ...base, source: "home_assistant", hub: { childIds: [], childrenOnline: 0 } };
        return { ...base, problem: "No Home Assistant entity mapped" };
      }
      if (!ha.ok) return { ...base, source: "home_assistant", problem: `Home Assistant unreachable: ${ha.error}` };

      const state = ha.value.states.get(entity);
      if (!state) {
        return { ...base, source: "home_assistant", problem: ha.value.errors.get(entity) ?? `Entity ${entity} not found` };
      }
      const batteryState = device.homeAssistant.batteryEntityId
        ? ha.value.states.get(device.homeAssistant.batteryEntityId)
        : undefined;
      const pct = haBatteryPercent(state, batteryState);
      const status: DeviceStatus = {
        ...base,
        source: "home_assistant",
        connectivity: haConnectivity(state.state),
        lastSeenAt: haLastSeen(state),
        battery: pct === null ? null : { percent: pct, level: batteryLevel(pct, this.settings.thresholds) },
      };
      if (device.homeAssistant.batteryEntityId && !batteryState) {
        status.note = ha.value.errors.get(device.homeAssistant.batteryEntityId) ?? "Battery entity unavailable";
      }
      if (device.kind === "contact_sensor") status.contact = haContact(state);
      if (device.kind === "motion_sensor") {
        const history = motionHistory?.ok ? motionHistory.value.get(entity) : undefined;
        status.motion = {
          detected: state.state === "on" ? true : state.state === "off" ? false : null,
          lastTriggeredAt: state.state === "on" ? state.last_changed : haLastMotion(history),
        };
      }
      if (device.kind === "hub") status.hub = { childIds: [], childrenOnline: 0 };
      return status;
    });

    // Hubs: count paired children; infer status from them when no hub entity is mapped.
    for (const hub of statuses.filter((s) => s.device.kind === "hub")) {
      const children = statuses.filter((s) => s.device.hubId === hub.device.id);
      hub.hub = {
        childIds: children.map((c) => c.device.id),
        childrenOnline: children.filter((c) => c.connectivity === "online").length,
      };
      if (hub.source === "home_assistant" && !hub.device.homeAssistant.stateEntityId) {
        const known = children.filter((c) => c.connectivity !== "unknown");
        hub.connectivity = !known.length
          ? "unknown"
          : known.some((c) => c.connectivity === "online")
            ? "online"
            : "offline";
        const seen = children.map((c) => (c.lastSeenAt ? Date.parse(c.lastSeenAt) : 0)).filter(Boolean);
        hub.lastSeenAt = seen.length ? new Date(Math.max(...seen)).toISOString() : null;
        hub.note = "No hub entity mapped — status inferred from paired sensors";
        if (!known.length) hub.problem = "No hub entity mapped and no paired sensor is reporting";
      }
    }

    const integrations = integrationStatuses(this.env, this.settings);
    return {
      mode: "live",
      simulated: false,
      generatedAt: new Date(now).toISOString(),
      siteName: this.settings.site.name,
      timeZone: this.settings.site.timeZone,
      devices: statuses,
      health: computeHealth(statuses, integrations, this.settings, now),
      integrations,
      recentEvents: sortNewestFirst(recent.events).slice(0, 30),
    };
  }

  async getEvents(query: EventQuery): Promise<{ events: CoopEvent[]; warnings: string[] }> {
    const warnings: string[] = [];
    const events: CoopEvent[] = [];
    const from = query.from.getTime();
    const to = query.to.getTime();
    // Coarse keys so concurrent polls share one upstream request.
    const window = `${Math.floor(from / 15_000)}:${Math.ceil(to / 15_000)}`;
    const wanted = (d: DeviceConfig) => !query.deviceIds?.length || query.deviceIds.includes(d.id);

    const sensors = this.devices.filter((d) => d.kind !== "camera" && d.homeAssistant.stateEntityId && wanted(d));
    const cameras = this.devices.filter((d) => d.kind === "camera" && d.frigate.cameraName && wanted(d));

    const jobs: Promise<void>[] = [];

    if (this.ha && sensors.length) {
      const client = this.ha;
      const ids = [
        ...new Set(sensors.flatMap((d) => [d.homeAssistant.stateEntityId, d.homeAssistant.batteryEntityId]).filter(Boolean)),
      ].sort();
      jobs.push(
        cached(`ha:history:${client.baseUrl}:${ids.join(",")}:${window}`, 15_000, () =>
          track("home_assistant", () => client.history(ids, query.from, query.to)),
        )
          .then((history) => {
            const series = indexHistory(history);
            for (const d of sensors) {
              events.push(
                ...haEventsFromHistory(
                  d,
                  series.get(d.homeAssistant.stateEntityId),
                  d.homeAssistant.batteryEntityId ? series.get(d.homeAssistant.batteryEntityId) : undefined,
                  this.settings.thresholds,
                ),
              );
            }
          })
          .catch((err: Error) => {
            warnings.push(`Home Assistant history unavailable: ${err.message}`);
          }),
      );
    }

    if (this.frigate && cameras.length) {
      const client = this.frigate;
      const byName = new Map(cameras.map((d) => [d.frigate.cameraName, d]));
      const names = [...byName.keys()].sort();
      jobs.push(
        cached(`frigate:events:${client.baseUrl}:${names.join(",")}:${window}`, 15_000, () =>
          track("frigate", () => client.events({ cameras: names, after: from, before: to, limit: 5000 })),
        )
          .then((list) => {
            for (const e of list) {
              const device = byName.get(e.camera);
              if (device) events.push(frigateEventToCoop(e, device));
            }
          })
          .catch((err: Error) => {
            warnings.push(`Frigate events unavailable: ${err.message}`);
          }),
      );
    }

    await Promise.all(jobs);
    return { events: filterEvents(events, query), warnings };
  }

  async getCameraFrame(deviceId: string, opts: { height?: number }): Promise<MediaResult> {
    const { cameraName, client } = this.camera(deviceId);
    try {
      const res = await client.latestFrame(cameraName, opts.height);
      const snapshot = await this.frigateSnapshot().catch(() => null);
      const online = (snapshot?.stats[cameraName]?.camera_fps ?? 0) > 0;
      return {
        body: await res.arrayBuffer(),
        contentType: res.headers.get("content-type") ?? "image/jpeg",
        capturedAt: online ? new Date().toISOString() : null,
        simulated: false,
      };
    } catch (err) {
      throw toProviderError(err);
    }
  }

  async openCameraStream(deviceId: string, opts: { height?: number; fps?: number; signal: AbortSignal }): Promise<MediaResult> {
    const { cameraName, client } = this.camera(deviceId);
    try {
      const res = await client.mjpeg(cameraName, { fps: opts.fps ?? 5, height: opts.height ?? 720, signal: opts.signal });
      if (!res.body) throw new ProviderError(502, "Frigate returned an empty stream");
      return {
        body: res.body,
        contentType: res.headers.get("content-type") ?? "multipart/x-mixed-replace; boundary=frame",
        capturedAt: null,
        simulated: false,
      };
    } catch (err) {
      throw toProviderError(err);
    }
  }

  async getEventThumbnail(eventId: string): Promise<MediaResult> {
    if (!eventId.startsWith(FRIGATE_EVENT_PREFIX)) throw new ProviderError(404, "No thumbnail for this event");
    if (!this.frigate) throw new ProviderError(503, this.frigateMissingReason());
    try {
      const res = await this.frigate.eventThumbnail(eventId.slice(FRIGATE_EVENT_PREFIX.length));
      return {
        body: await res.arrayBuffer(),
        contentType: res.headers.get("content-type") ?? "image/jpeg",
        capturedAt: null,
        simulated: false,
      };
    } catch (err) {
      throw toProviderError(err);
    }
  }

  async getIntegrationStatus(opts: { probe: boolean }): Promise<IntegrationStatus[]> {
    return opts.probe ? probeIntegrations(this.env, this.settings) : integrationStatuses(this.env, this.settings);
  }
}

function toProviderError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;
  if (err instanceof FrigateError) {
    return new ProviderError(err.status === 404 ? 404 : 502, `Frigate: ${err.message}`);
  }
  return new ProviderError(502, (err as Error)?.message ?? "Upstream error");
}
