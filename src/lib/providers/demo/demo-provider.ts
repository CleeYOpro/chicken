import "server-only";
import type { CoopSettings, DeviceConfig } from "@/lib/settings/schema";
import type { CoopEvent, DeviceStatus, EventQuery, IntegrationStatus, SystemSnapshot } from "@/lib/domain/types";
import { computeHealth, batteryLevel } from "@/lib/domain/health";
import { filterEvents, sortNewestFirst } from "@/lib/domain/events";
import { DAY, HOUR } from "@/lib/domain/time";
import type { ServerEnv } from "@/lib/server/env";
import type { DoorChange } from "@/lib/server/door-log";
import { integrationStatuses, probeIntegrations } from "../integrations";
import { ProviderError, type CoopProvider, type MediaResult } from "../types";
import {
  activeOutage,
  doorChangesFor,
  forcedOfflineMap,
  lastHeartbeat,
  simulateEvents,
  simulatedBattery,
} from "./simulation";
import { demoCameraFrame, demoDetectionThumbnail } from "./placeholder-frame";

/**
 * Demo provider: a fully offline simulation of the coop's devices.
 * Every payload it returns is marked simulated / source "demo".
 */
export class DemoProvider implements CoopProvider {
  readonly mode = "demo" as const;

  constructor(
    private readonly settings: CoopSettings,
    private readonly env: ServerEnv,
    private readonly doorLog: readonly DoorChange[] = [],
  ) {}

  private get devices(): DeviceConfig[] {
    return this.settings.devices.filter((d) => d.enabled);
  }

  private device(id: string): DeviceConfig {
    const d = this.devices.find((x) => x.id === id);
    if (!d) throw new ProviderError(404, `Unknown device "${id}"`);
    return d;
  }

  async getSnapshot(): Promise<SystemSnapshot> {
    const now = Date.now();
    const ctx = { settings: this.settings, now, doorLog: this.doorLog };
    const devices = this.devices;
    const recent = simulateEvents(devices, now - 2 * DAY, now, ctx);
    const forced = forcedOfflineMap(devices, this.settings);

    const byDevice = new Map<string, CoopEvent[]>();
    for (const e of sortNewestFirst(recent)) {
      const list = byDevice.get(e.deviceId) ?? [];
      list.push(e);
      byDevice.set(e.deviceId, list);
    }

    const statuses: DeviceStatus[] = devices.map((device) => {
      const events = byDevice.get(device.id) ?? [];
      const forcedSince = forced.get(device.id);
      const hubDown = Boolean(device.hubId && forced.has(device.hubId));
      const lastEventAt = events[0] ? Date.parse(events[0].timestamp) : 0;
      const pct = simulatedBattery(device, now);

      const status: DeviceStatus = {
        device,
        connectivity: "online",
        lastSeenAt: null,
        battery: pct === null ? null : { percent: pct, level: batteryLevel(pct, this.settings.thresholds) },
        source: "demo",
      };

      if (device.kind === "camera") {
        const outage = activeOutage(device, now);
        const offlineSince = forcedSince ?? outage?.start;
        status.connectivity = offlineSince !== undefined ? "offline" : "online";
        const lastFrame = offlineSince ?? now - 1000;
        status.lastSeenAt = new Date(lastFrame).toISOString();
        status.camera = { streamAvailable: false, lastFrameAt: status.lastSeenAt, fps: offlineSince !== undefined ? 0 : 15, detectEnabled: true };
        return status;
      }

      if (device.kind === "contact_sensor") {
        const last = events.find((e) => e.type === "door_opened" || e.type === "door_closed");
        // A keyboard change older than the recent window still decides the current state.
        const change = last ? undefined : doorChangesFor(device.id, ctx).at(-1);
        status.contact = last
          ? { state: last.type === "door_opened" ? "open" : "closed", lastChangedAt: last.timestamp }
          : { state: change?.state ?? "closed", lastChangedAt: change ? new Date(change.t).toISOString() : null };
      }

      if (device.kind === "motion_sensor") {
        const last = events.find((e) => e.type === "motion");
        status.motion = {
          detected: Boolean(last && last.endTimestamp === null),
          lastTriggeredAt: last?.timestamp ?? null,
        };
      }

      if (device.kind === "hub") {
        const children = devices.filter((d) => d.hubId === device.id).map((d) => d.id);
        status.hub = { childIds: children, childrenOnline: children.filter((id) => !forced.has(id)).length };
      }

      const seen = Math.max(lastHeartbeat(device, now), lastEventAt);
      if (forcedSince !== undefined) {
        status.connectivity = "offline";
        status.lastSeenAt = new Date(Math.min(seen, forcedSince)).toISOString();
        if (hubDown) status.note = "Unreachable while its hub is offline; showing last known state";
      } else {
        status.lastSeenAt = new Date(device.kind === "hub" ? now - 4000 : seen).toISOString();
      }
      return status;
    });

    const integrations = integrationStatuses(this.env, this.settings);
    return {
      mode: "demo",
      simulated: true,
      generatedAt: new Date(now).toISOString(),
      siteName: this.settings.site.name,
      timeZone: this.settings.site.timeZone,
      devices: statuses,
      health: computeHealth(statuses, integrations, this.settings, now),
      integrations,
      recentEvents: sortNewestFirst(recent.filter((e) => Date.parse(e.timestamp) >= now - DAY)).slice(0, 30),
    };
  }

  async getEvents(query: EventQuery) {
    const now = Date.now();
    const from = Math.max(query.from.getTime(), now - 90 * DAY);
    const events = simulateEvents(this.devices, from, query.to.getTime(), { settings: this.settings, now, doorLog: this.doorLog });
    return { events: filterEvents(events, query), warnings: [] };
  }

  async getCameraFrame(deviceId: string, opts: { height?: number }): Promise<MediaResult> {
    const device = this.device(deviceId);
    if (device.kind !== "camera") throw new ProviderError(400, `${device.name} is not a camera`);
    const now = Date.now();
    const forced = this.settings.demo.forcedOffline.find((f) => f.deviceId === deviceId);
    const outage = activeOutage(device, now);
    const offlineSince = forced ? Date.parse(forced.since) : outage?.start;
    const capturedAt = offlineSince ?? now;
    return {
      body: demoCameraFrame({
        name: device.name,
        capturedAt,
        timeZone: this.settings.site.timeZone,
        height: opts.height,
        offline: offlineSince !== undefined,
      }),
      contentType: "image/svg+xml; charset=utf-8",
      capturedAt: new Date(capturedAt).toISOString(),
      simulated: true,
    };
  }

  async openCameraStream(): Promise<MediaResult> {
    throw new ProviderError(501, "Live streams are not available in demo mode");
  }

  async getEventThumbnail(eventId: string): Promise<MediaResult> {
    // demo:<deviceId>:<label>:<hourIndex>:<n>
    const [, deviceId, label, hour] = eventId.split(":");
    const device = this.devices.find((d) => d.id === deviceId);
    const h = Number(hour);
    if (!device || device.kind !== "camera" || !label || !Number.isInteger(h)) throw new ProviderError(404, "Thumbnail not found");
    const now = Date.now();
    const events = simulateEvents([device], h * HOUR, (h + 1) * HOUR, { settings: this.settings, now, doorLog: this.doorLog });
    const e = events.find((x) => x.id === eventId);
    if (!e) throw new ProviderError(404, "Thumbnail not found");
    return {
      body: demoDetectionThumbnail({ label: e.details?.label ?? label, score: e.details?.score, cameraName: device.name }),
      contentType: "image/svg+xml; charset=utf-8",
      capturedAt: e.timestamp,
      simulated: true,
    };
  }

  async getIntegrationStatus(opts: { probe: boolean }): Promise<IntegrationStatus[]> {
    return opts.probe ? probeIntegrations(this.env, this.settings) : integrationStatuses(this.env, this.settings);
  }
}
