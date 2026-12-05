/**
 * Pure event utilities: classification, filtering and aggregation.
 * Used on the server (API responses) and the client (charts) alike.
 */
import type {
  BucketSize,
  CoopEvent,
  EventBucket,
  EventCategory,
  EventQuery,
  EventType,
} from "./types";
import { EVENT_TYPES } from "./types";
import { DAY, HOUR, dayKey, nextZonedDay, startOfZonedDay } from "./time";

export const EVENT_TYPE_META: Record<EventType, { label: string; category: EventCategory }> = {
  motion: { label: "Motion", category: "motion" },
  object_detected: { label: "Camera detection", category: "motion" },
  door_opened: { label: "Door opened", category: "door" },
  door_closed: { label: "Door closed", category: "door" },
  device_offline: { label: "Device offline", category: "connectivity" },
  device_online: { label: "Device reconnected", category: "connectivity" },
  battery_low: { label: "Battery warning", category: "battery" },
};

export const EVENT_CATEGORY_LABEL: Record<EventCategory, string> = {
  motion: "Motion & detections",
  door: "Door",
  connectivity: "Connectivity",
  battery: "Battery",
};

/** Labels that warrant attention around a flock (Frigate object labels). */
export const PREDATOR_LABELS = new Set(["cat", "dog", "fox", "raccoon", "bear", "hawk", "coyote", "opossum", "skunk"]);

export function categoryOf(type: EventType): EventCategory {
  return EVENT_TYPE_META[type].category;
}

export function isEventType(v: string): v is EventType {
  return (EVENT_TYPES as readonly string[]).includes(v);
}

export function filterEvents(events: CoopEvent[], q: EventQuery): CoopEvent[] {
  const from = q.from.getTime();
  const to = q.to.getTime();
  const devices = q.deviceIds?.length ? new Set(q.deviceIds) : null;
  const types = q.types?.length ? new Set(q.types) : null;
  return events.filter((e) => {
    const t = Date.parse(e.timestamp);
    if (t < from || t > to) return false;
    if (devices && !devices.has(e.deviceId)) return false;
    if (types && !types.has(e.type)) return false;
    return true;
  });
}

export function sortNewestFirst(events: CoopEvent[]): CoopEvent[] {
  return [...events].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
}

/** Hourly buckets up to 48 h, daily beyond that. */
export function pickBucketSize(from: Date, to: Date): BucketSize {
  return to.getTime() - from.getTime() <= 48 * HOUR ? "hour" : "day";
}

function emptyBucket(start: number, key: string): EventBucket {
  return { start: new Date(start).toISOString(), key, total: 0, motion: 0, door: 0, connectivity: 0, battery: 0 };
}

/**
 * Count events per time bucket and category. Every bucket in the range is
 * present (zero-filled) so charts show gaps honestly.
 */
export function bucketEvents(
  events: CoopEvent[],
  from: Date,
  to: Date,
  size: BucketSize,
  timeZone: string,
): EventBucket[] {
  const buckets: EventBucket[] = [];
  const index = new Map<string, EventBucket>();
  const end = to.getTime();

  if (size === "hour") {
    for (let t = Math.floor(from.getTime() / HOUR) * HOUR; t <= end; t += HOUR) {
      const b = emptyBucket(t, new Date(t).toISOString());
      buckets.push(b);
      index.set(b.key, b);
    }
  } else {
    let guard = 0;
    for (let t = startOfZonedDay(from.getTime(), timeZone); t <= end && guard < 400; guard++) {
      const b = emptyBucket(t, dayKey(t, timeZone));
      buckets.push(b);
      index.set(b.key, b);
      t = nextZonedDay(t, timeZone);
    }
  }

  for (const e of events) {
    const t = Date.parse(e.timestamp);
    const key = size === "hour" ? new Date(Math.floor(t / HOUR) * HOUR).toISOString() : dayKey(t, timeZone);
    const b = index.get(key);
    if (!b) continue;
    b.total += 1;
    b[categoryOf(e.type)] += 1;
  }
  return buckets;
}

export function countByType(events: CoopEvent[]): Record<EventType, number> {
  const counts = Object.fromEntries(EVENT_TYPES.map((t) => [t, 0])) as Record<EventType, number>;
  for (const e of events) counts[e.type] += 1;
  return counts;
}

export interface DoorInterval {
  start: number;
  end: number;
  /** The interval was still open when the range ended. */
  ongoing: boolean;
}

/**
 * Reconstruct door-open intervals from opened/closed events.
 * `events` may be in any order; only door events for one device are considered.
 * An initial "closed" state is assumed unless the first event is a close.
 */
export function doorOpenIntervals(events: CoopEvent[], from: number, to: number): DoorInterval[] {
  const door = events
    .filter((e) => e.type === "door_opened" || e.type === "door_closed")
    .map((e) => ({ t: Date.parse(e.timestamp), open: e.type === "door_opened" }))
    .sort((a, b) => a.t - b.t);

  const out: DoorInterval[] = [];
  let openSince: number | null = null;
  if (door.length && !door[0].open && door[0].t > from) openSince = from;

  for (const d of door) {
    if (d.open && openSince === null) openSince = Math.max(d.t, from);
    else if (!d.open && openSince !== null) {
      if (d.t > from) out.push({ start: openSince, end: Math.min(d.t, to), ongoing: false });
      openSince = null;
    }
  }
  if (openSince !== null && openSince < to) out.push({ start: openSince, end: to, ongoing: true });
  return out;
}

export function totalDuration(intervals: DoorInterval[]): number {
  return intervals.reduce((sum, i) => sum + (i.end - i.start), 0);
}

/** Split [from, to) into whole site-local days, newest last. */
export function zonedDays(from: number, to: number, timeZone: string): { key: string; start: number; end: number }[] {
  const days: { key: string; start: number; end: number }[] = [];
  let guard = 0;
  for (let t = startOfZonedDay(from, timeZone); t < to && guard < 400; guard++) {
    const next = nextZonedDay(t, timeZone);
    days.push({ key: dayKey(t, timeZone), start: t, end: next });
    t = next;
  }
  return days;
}

export const RANGE_PRESETS = [
  { id: "24h", label: "Last 24 hours", ms: DAY },
  { id: "48h", label: "Last 48 hours", ms: 2 * DAY },
  { id: "7d", label: "Last 7 days", ms: 7 * DAY },
  { id: "14d", label: "Last 14 days", ms: 14 * DAY },
  { id: "30d", label: "Last 30 days", ms: 30 * DAY },
] as const;
