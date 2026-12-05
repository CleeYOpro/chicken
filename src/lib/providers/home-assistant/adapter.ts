import "server-only";
import type { CoopSettings, DeviceConfig } from "@/lib/settings/schema";
import type { Connectivity, ContactReading, CoopEvent, Severity } from "@/lib/domain/types";
import type { HaHistoryEntry, HaState } from "./client";

/**
 * Mapping from Home Assistant entity states to CoopControl models.
 *
 * Conventions (HA binary_sensor):
 *   door / opening device class:  "on" = open,     "off" = closed
 *   motion / occupancy class:     "on" = detected, "off" = clear
 *   "unavailable" = the integration lost contact with the device
 */

export function haConnectivity(state: string | undefined): Connectivity {
  if (state === undefined) return "unknown";
  if (state === "unavailable") return "offline";
  if (state === "unknown") return "unknown";
  return "online";
}

export function haLastSeen(s: HaState): string {
  return s.last_reported ?? s.last_updated ?? s.last_changed;
}

/** Battery % from a dedicated battery sensor, falling back to common attributes on the main entity. */
export function haBatteryPercent(main?: HaState, battery?: HaState): number | null {
  const candidates: unknown[] = [battery?.state, main?.attributes?.battery_level, main?.attributes?.battery];
  for (const c of candidates) {
    const n = typeof c === "number" ? c : typeof c === "string" && c.trim() !== "" ? Number(c) : NaN;
    if (Number.isFinite(n)) return Math.max(0, Math.min(100, Math.round(n)));
  }
  return null;
}

export function haContact(s: HaState): ContactReading {
  return {
    state: s.state === "on" ? "open" : s.state === "off" ? "closed" : "unknown",
    lastChangedAt: s.last_changed,
  };
}

/** Most recent off→on transition in a motion entity's history. */
export function haLastMotion(series: HaHistoryEntry[] | undefined): string | null {
  if (!series?.length) return null;
  for (let i = series.length - 1; i >= 0; i--) {
    if (series[i].state === "on" && (i === 0 || series[i - 1].state !== "on")) return series[i].last_changed;
  }
  return null;
}

/** Index history series by entity id (only the first entry of each series names its entity). */
export function indexHistory(series: HaHistoryEntry[][]): Map<string, HaHistoryEntry[]> {
  const map = new Map<string, HaHistoryEntry[]>();
  for (const s of series) {
    const id = s[0]?.entity_id;
    if (id) map.set(id, s);
  }
  return map;
}

function mk(
  device: DeviceConfig,
  entityId: string,
  type: CoopEvent["type"],
  t: string,
  summary: string,
  severity: Severity = "info",
  extra: Partial<CoopEvent> = {},
): CoopEvent {
  return {
    id: `ha:${entityId}:${type}:${t}`,
    deviceId: device.id,
    type,
    timestamp: new Date(t).toISOString(),
    severity,
    summary,
    source: "home_assistant",
    ...extra,
  };
}

function minutesBetween(a: string, b: string) {
  return Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 60_000));
}

/** Derive CoopControl events from a device's state history (and optional battery history). */
export function haEventsFromHistory(
  device: DeviceConfig,
  stateSeries: HaHistoryEntry[] | undefined,
  batterySeries: HaHistoryEntry[] | undefined,
  thresholds: CoopSettings["thresholds"],
): CoopEvent[] {
  const out: CoopEvent[] = [];
  const entityId = device.homeAssistant.stateEntityId;

  if (stateSeries?.length) {
    let lastKnown = stateSeries[0].state;
    let offlineAt = lastKnown === "unavailable" ? stateSeries[0].last_changed : null;
    let openedAt: string | null = lastKnown === "on" ? stateSeries[0].last_changed : null;
    let motion: CoopEvent | null = null;

    for (let i = 1; i < stateSeries.length; i++) {
      const { state, last_changed: t } = stateSeries[i];

      if (state === "unavailable") {
        if (!offlineAt) {
          offlineAt = t;
          out.push(mk(device, entityId, "device_offline", t, `${device.name} unavailable`, device.kind === "hub" ? "critical" : "warning"));
        }
        continue;
      }
      if (offlineAt) {
        out.push(mk(device, entityId, "device_online", t, `${device.name} reconnected after ${minutesBetween(offlineAt, t)} min`));
        offlineAt = null;
      }
      if (state !== "on" && state !== "off") continue;

      if (device.kind === "contact_sensor" && state !== lastKnown) {
        if (state === "on") {
          openedAt = t;
          out.push(mk(device, entityId, "door_opened", t, "Door opened"));
        } else {
          out.push(
            mk(device, entityId, "door_closed", t, openedAt ? `Door closed after ${minutesBetween(openedAt, t)} min` : "Door closed"),
          );
          openedAt = null;
        }
      }

      if (device.kind === "motion_sensor") {
        if (state === "on" && lastKnown !== "on") {
          motion = mk(device, entityId, "motion", t, "Motion detected", "info", { endTimestamp: null });
          out.push(motion);
        } else if (state === "off" && motion) {
          motion.endTimestamp = new Date(t).toISOString();
          motion = null;
        }
      }
      lastKnown = state;
    }
  }

  if (batterySeries && batterySeries.length > 1) {
    const batteryEntity = device.homeAssistant.batteryEntityId || entityId;
    let prev = Number(batterySeries[0].state);
    for (let i = 1; i < batterySeries.length; i++) {
      const v = Number(batterySeries[i].state);
      if (!Number.isFinite(v)) continue;
      const t = batterySeries[i].last_changed;
      for (const [limit, severity, word] of [
        [thresholds.batteryCriticalPercent, "critical", "critical"],
        [thresholds.batteryLowPercent, "warning", "low"],
      ] as const) {
        if (v <= limit && (!Number.isFinite(prev) || prev > limit)) {
          out.push(
            mk(device, `${batteryEntity}:${limit}`, "battery_low", t, `Battery ${word} (${Math.round(v)}%)`, severity, {
              details: { batteryPercent: Math.round(v) },
            }),
          );
          break;
        }
      }
      prev = v;
    }
  }
  return out;
}
