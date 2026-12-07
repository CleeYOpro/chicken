/**
 * Deterministic coop simulation for demo mode.
 *
 * Every event is derived from a seeded PRNG keyed by (device, hour) or
 * (device, local day), so history is stable across refreshes and queries,
 * and new events "arrive" naturally as wall-clock time advances. Nothing
 * here touches the network. All output is tagged source: "demo".
 */
import type { CoopSettings, DeviceConfig } from "@/lib/settings/schema";
import type { CoopEvent, Severity } from "@/lib/domain/types";
import { DAY, HOUR, MINUTE, dayKey, zonedParts } from "@/lib/domain/time";
import type { DoorChange } from "@/lib/server/door-log";

// ---------------------------------------------------------------------------
// Seeded randomness
// ---------------------------------------------------------------------------

function hash(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 seeded from the joined parts. */
export function seeded(...parts: (string | number)[]): () => number {
  let a = hash(parts.join("|"));
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(r: () => number, lambda: number): number {
  if (lambda <= 0) return 0;
  const limit = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > limit && k < 60);
  return k - 1;
}

// ---------------------------------------------------------------------------
// Behaviour profiles
// ---------------------------------------------------------------------------

/** Relative flock activity by local hour: roosting overnight, peak late morning. */
const FLOCK_ACTIVITY = [
  0.05, 0.05, 0.05, 0.05, 0.08, 0.3, 1.2, 3.2, 4.2, 4.6, 5.0, 5.6, 6.0, 5.2, 4.8, 4.4, 4.0, 3.6, 1.8, 0.5, 0.15, 0.1,
  0.06, 0.05,
];

interface CameraProfile {
  /** Multiplier on flock activity for "bird" detections. */
  birds: number;
  /** Chance per chore hour of a "person" detection. */
  people: number;
  /** Chance per night hour of a cat/dog detection. */
  predators: number;
  /** Chance per hour of a Wi-Fi drop-out. */
  outagePerHour: number;
}

const CAMERA_PROFILES: Record<string, CameraProfile> = {
  "cam-backdoor": { birds: 0.12, people: 0.9, predators: 0.01, outagePerHour: 0.01 },
  "cam-coopdoor": { birds: 0.8, people: 0.7, predators: 0.015, outagePerHour: 0.02 },
  "cam-cooppatio": { birds: 1.0, people: 0.25, predators: 0.02, outagePerHour: 0.02 },
  "cam-eglu": { birds: 0.55, people: 0.1, predators: 0.0, outagePerHour: 0.01 },
  // The run camera is furthest from the access point and drops out now and then.
  "cam-mainrun": { birds: 1.3, people: 0.2, predators: 0.03, outagePerHour: 0.12 },
};
const DEFAULT_CAMERA_PROFILE: CameraProfile = { birds: 0.6, people: 0.2, predators: 0.01, outagePerHour: 0.02 };
const CHORE_HOURS = new Set([7, 12, 17, 18]);

function cameraProfile(id: string): CameraProfile {
  return CAMERA_PROFILES[id] ?? DEFAULT_CAMERA_PROFILE;
}

interface BatteryProfile {
  anchor: number;
  drainPerDay: number;
  cycleDays: number;
}

function batteryProfile(device: DeviceConfig): BatteryProfile | null {
  const shift = device.id === "motion-sensor" || device.id === "contact-sensor" ? 0 : (hash(device.id) % 60) * DAY;
  // PIR sensors drain quickly; the motion sensor is due for a battery change.
  if (device.kind === "motion_sensor") return { anchor: Date.UTC(2026, 6, 22) + shift, drainPerDay: 0.64, cycleDays: 150 };
  if (device.kind === "contact_sensor") return { anchor: Date.UTC(2026, 2, 1) + shift, drainPerDay: 0.08, cycleDays: 1100 };
  return null;
}

export function simulatedBattery(device: DeviceConfig, t: number): number | null {
  const p = batteryProfile(device);
  if (!p) return null;
  const days = (t - p.anchor) / DAY;
  const phase = ((days % p.cycleDays) + p.cycleDays) % p.cycleDays;
  return Math.max(1, Math.round(100 - p.drainPerDay * phase));
}

// ---------------------------------------------------------------------------
// Event generation
// ---------------------------------------------------------------------------

export interface SimContext {
  settings: CoopSettings;
  now: number;
  /** Door changes made from the keyboard, oldest first or in any order. */
  doorLog?: readonly DoorChange[];
}

interface Outage {
  start: number;
  end: number;
}

function event(
  device: DeviceConfig,
  key: string,
  type: CoopEvent["type"],
  t: number,
  summary: string,
  severity: Severity = "info",
  extra: Partial<CoopEvent> = {},
): CoopEvent {
  return {
    id: `demo:${device.id}:${key}`,
    deviceId: device.id,
    type,
    timestamp: new Date(Math.round(t)).toISOString(),
    severity,
    summary,
    source: "demo",
    ...extra,
  };
}

export function outageInHour(device: DeviceConfig, hourIndex: number): Outage | null {
  if (device.kind !== "camera") return null;
  const r = seeded(device.id, "outage", hourIndex);
  if (r() >= cameraProfile(device.id).outagePerHour) return null;
  const start = hourIndex * HOUR + r() * HOUR * 0.9;
  return { start, end: start + (6 + r() * 44) * MINUTE };
}

export function activeOutage(device: DeviceConfig, t: number): Outage | null {
  const h = Math.floor(t / HOUR);
  for (const o of [outageInHour(device, h), outageInHour(device, h - 1)]) {
    if (o && t >= o.start && t < o.end) return o;
  }
  return null;
}

function cameraHour(device: DeviceConfig, h: number, localHour: number): CoopEvent[] {
  const out: CoopEvent[] = [];
  const prof = cameraProfile(device.id);
  const r = seeded(device.id, "cam", h);
  const outage = outageInHour(device, h);
  const prev = outageInHour(device, h - 1);
  const down = (t: number) => [outage, prev].some((o) => o && t >= o.start && t < o.end);

  if (outage) {
    const mins = Math.round((outage.end - outage.start) / MINUTE);
    out.push(event(device, `off:${h}`, "device_offline", outage.start, `${device.name} disconnected`, "warning"));
    out.push(event(device, `on:${h}`, "device_online", outage.end, `${device.name} reconnected after ${mins} min`));
  }

  const detection = (n: number, label: string, t: number, score: number, durS: number, severity: Severity) =>
    event(
      device,
      `${label}:${h}:${n}`,
      "object_detected",
      t,
      `${label[0].toUpperCase()}${label.slice(1)} detected (${Math.round(score * 100)}%)${severity === "warning" ? " — possible predator" : ""}`,
      severity,
      {
        endTimestamp: new Date(Math.round(t + durS * 1000)).toISOString(),
        details: { label, score: Math.round(score * 100) / 100, hasThumbnail: true, zones: [] },
      },
    );

  const birds = poisson(r, FLOCK_ACTIVITY[localHour] * prof.birds * 0.55);
  for (let i = 0; i < birds; i++) {
    const t = h * HOUR + r() * HOUR;
    const score = 0.7 + r() * 0.27;
    const dur = 8 + r() * 110;
    if (!down(t)) out.push(detection(i, "bird", t, score, dur, "info"));
  }
  if (CHORE_HOURS.has(localHour) && r() < prof.people) {
    const t = h * HOUR + r() * HOUR;
    if (!down(t)) out.push(detection(0, "person", t, 0.82 + r() * 0.15, 30 + r() * 240, "info"));
  }
  if ((localHour >= 20 || localHour < 6) && r() < prof.predators) {
    const t = h * HOUR + r() * HOUR;
    const label = r() < 0.7 ? "cat" : "dog";
    if (!down(t)) out.push(detection(0, label, t, 0.6 + r() * 0.3, 10 + r() * 60, "warning"));
  }
  return out;
}

function motionHour(device: DeviceConfig, h: number, localHour: number): CoopEvent[] {
  const r = seeded(device.id, "pir", h);
  const n = Math.min(14, poisson(r, FLOCK_ACTIVITY[localHour] * 1.15));
  const out: CoopEvent[] = [];
  for (let i = 0; i < n; i++) {
    const t = h * HOUR + r() * HOUR;
    const dur = 30 + r() * 90;
    out.push(
      event(device, `pir:${h}:${i}`, "motion", t, "Motion detected", "info", {
        endTimestamp: new Date(Math.round(t + dur * 1000)).toISOString(),
      }),
    );
  }
  return out;
}

interface DoorSession {
  openMin: number;
  durationMin: number;
}

/** A day of coop chores: morning let-out, egg check, evening lock-up, sometimes a late check. */
function doorSchedule(deviceId: string, localDay: string): DoorSession[] {
  const r = seeded(deviceId, "door", localDay);
  const s: DoorSession[] = [{ openMin: 6 * 60 + 35 + r() * 45, durationMin: 4 + r() * 12 }];
  if (r() < 0.75) s.push({ openMin: 11 * 60 + r() * 240, durationMin: 2 + r() * 4 });
  s.push({ openMin: 17 * 60 + 20 + r() * 90, durationMin: 3 + r() * 9 });
  if (r() < 0.35) s.push({ openMin: 21 * 60 + 30 + r() * 130, durationMin: 1 + r() * 2.5 });
  return s;
}

function doorHour(device: DeviceConfig, h: number, timeZone: string): CoopEvent[] {
  const start = h * HOUR;
  const p = zonedParts(start, timeZone);
  const startMin = p.hour * 60 + p.minute;
  const out: CoopEvent[] = [];
  doorSchedule(device.id, dayKey(start, timeZone)).forEach((s, i) => {
    if (s.openMin < startMin || s.openMin >= startMin + 60) return;
    const opened = start + (s.openMin - startMin) * MINUTE;
    const closed = opened + s.durationMin * MINUTE;
    const mins = Math.max(1, Math.round(s.durationMin));
    out.push(event(device, `open:${h}:${i}`, "door_opened", opened, "Door opened"));
    out.push(event(device, `close:${h}:${i}`, "door_closed", closed, `Door closed after ${mins} min`));
  });
  return out;
}

function batteryEvents(device: DeviceConfig, from: number, to: number, ctx: SimContext): CoopEvent[] {
  const p = batteryProfile(device);
  if (!p) return [];
  const cycleMs = p.cycleDays * DAY;
  const { batteryLowPercent: low, batteryCriticalPercent: crit } = ctx.settings.thresholds;
  const out: CoopEvent[] = [];
  for (const level of [low, crit]) {
    const offset = ((100 - level) / p.drainPerDay) * DAY;
    if (offset >= cycleMs) continue;
    const k0 = Math.floor((from - p.anchor) / cycleMs) - 1;
    const k1 = Math.ceil((to - p.anchor) / cycleMs);
    for (let k = k0; k <= k1; k++) {
      const t = p.anchor + k * cycleMs + offset;
      if (t < from || t > to) continue;
      const critical = level === crit;
      out.push(
        event(
          device,
          `battery:${level}:${k}`,
          "battery_low",
          t,
          `Battery ${critical ? "critical" : "low"} (${level}%) — replace soon`,
          critical ? "critical" : "warning",
          { details: { batteryPercent: level } },
        ),
      );
    }
  }
  return out;
}

/** Keyboard door changes for one sensor at or before `now`, oldest first. */
export function doorChangesFor(deviceId: string, ctx: SimContext): { state: DoorChange["state"]; t: number }[] {
  return (ctx.doorLog ?? [])
    .filter((c) => c.deviceId === deviceId)
    .map((c) => ({ state: c.state, t: Date.parse(c.at) }))
    .filter((c) => c.t <= ctx.now)
    .sort((a, b) => a.t - b.t);
}

/**
 * Keyboard door changes take over from the simulated chore schedule at the
 * first change: scheduled door events from then on are dropped, so the door
 * only moves when it is toggled.
 */
function applyDoorChanges(device: DeviceConfig, events: CoopEvent[], changes: { state: DoorChange["state"]; t: number }[], cutoff: number): CoopEvent[] {
  const takeover = changes[0].t;
  const kept = events.filter((e) => !(e.type.startsWith("door_") && Date.parse(e.timestamp) >= takeover));
  const lastBefore = kept
    .filter((e) => e.type.startsWith("door_"))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
    .at(-1);
  let openedAt = lastBefore?.type === "door_opened" ? Date.parse(lastBefore.timestamp) : null;

  for (const c of changes) {
    if (c.t >= cutoff) break;
    if (c.state === "open") {
      kept.push(event(device, `door-change:${c.t}`, "door_opened", c.t, "Door opened"));
      openedAt = c.t;
    } else {
      const summary = openedAt !== null ? `Door closed after ${Math.max(1, Math.round((c.t - openedAt) / MINUTE))} min` : "Door closed";
      kept.push(event(device, `door-change:${c.t}`, "door_closed", c.t, summary));
      openedAt = null;
    }
  }
  return kept;
}

/** Ids of devices that are forced offline in demo mode, including children of forced-offline hubs, with since times. */
export function forcedOfflineMap(devices: DeviceConfig[], settings: CoopSettings): Map<string, number> {
  const map = new Map<string, number>();
  for (const f of settings.demo.forcedOffline) map.set(f.deviceId, Date.parse(f.since));
  for (const d of devices) {
    const hubSince = d.hubId ? map.get(d.hubId) : undefined;
    if (hubSince !== undefined && !map.has(d.id)) map.set(d.id, hubSince);
  }
  return map;
}

/**
 * All simulated events for `devices` with timestamps in [from, min(to, now)].
 * Unsorted.
 */
export function simulateEvents(devices: DeviceConfig[], from: number, to: number, ctx: SimContext): CoopEvent[] {
  const end = Math.min(to, ctx.now);
  if (end < from) return [];
  const tz = ctx.settings.site.timeZone;
  const forced = forcedOfflineMap(devices, ctx.settings);
  const directlyForced = new Set(ctx.settings.demo.forcedOffline.map((f) => f.deviceId));
  const doorOpenSince = ctx.settings.demo.doorLeftOpenSince ? Date.parse(ctx.settings.demo.doorLeftOpenSince) : null;

  const h0 = Math.floor((from - HOUR) / HOUR);
  const h1 = Math.floor(end / HOUR);
  const out: CoopEvent[] = [];

  for (const device of devices) {
    const raw: CoopEvent[] = [];
    for (let h = h0; h <= h1; h++) {
      const localHour = zonedParts(h * HOUR, tz).hour;
      if (device.kind === "camera") raw.push(...cameraHour(device, h, localHour));
      else if (device.kind === "motion_sensor") raw.push(...motionHour(device, h, localHour));
      else if (device.kind === "contact_sensor") raw.push(...doorHour(device, h, tz));
    }
    raw.push(...batteryEvents(device, from, end, ctx));

    // Demo scenarios: a forced outage silences the device from `since` on.
    const offSince = forced.get(device.id);
    let events = offSince === undefined ? raw : raw.filter((e) => Date.parse(e.timestamp) < offSince);
    if (offSince !== undefined && directlyForced.has(device.id)) {
      events.push(event(device, `forced-off:${offSince}`, "device_offline", offSince, `${device.name} disconnected`, device.kind === "hub" ? "critical" : "warning"));
    }
    if (device.kind === "contact_sensor" && doorOpenSince !== null) {
      events = events.filter((e) => !(e.type.startsWith("door_") && Date.parse(e.timestamp) >= doorOpenSince));
      events.push(event(device, `held-open:${doorOpenSince}`, "door_opened", doorOpenSince, "Door opened"));
    }
    if (device.kind === "contact_sensor") {
      const changes = doorChangesFor(device.id, ctx);
      if (changes.length) events = applyDoorChanges(device, events, changes, offSince ?? Infinity);
    }

    for (const e of events) {
      const t = Date.parse(e.timestamp);
      if (t < from || t > end) continue;
      if (e.endTimestamp && Date.parse(e.endTimestamp) > ctx.now) e.endTimestamp = null;
      out.push(e);
    }
  }
  return out;
}

/** Time of the last periodic sensor heartbeat before `now`. */
export function lastHeartbeat(device: DeviceConfig, now: number): number {
  const period = 50 * MINUTE;
  const offset = hash(device.id) % period;
  return Math.floor((now - offset) / period) * period + offset;
}
