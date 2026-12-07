/**
 * Time-zone aware helpers. The coop runs on local (site) time: curfew rules,
 * "today", daily buckets and the demo simulation all use the site's IANA
 * time zone rather than the server's or the browser's.
 */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
  second: number;
  weekday: number; // 0 = Sunday
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function partsFormatter(timeZone: string) {
  let f = partsFormatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
      weekday: "short",
    });
    partsFormatters.set(timeZone, f);
  }
  return f;
}

export function zonedParts(t: number | Date, timeZone: string): ZonedParts {
  const out: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const p of partsFormatter(timeZone).formatToParts(t)) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAYS.indexOf(out.weekday ?? "Sun"),
  };
}

/** YYYY-MM-DD of the local calendar day containing `t`. */
export function dayKey(t: number | Date, timeZone: string): string {
  const p = zonedParts(t, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function minuteOfDay(t: number | Date, timeZone: string): number {
  const p = zonedParts(t, timeZone);
  return p.hour * 60 + p.minute;
}

/** UTC instant of local midnight for the day containing `t`. Handles DST shifts. */
export function startOfZonedDay(t: number, timeZone: string): number {
  const p = zonedParts(t, timeZone);
  let guess = t - ((p.hour * 60 + p.minute) * 60 + p.second) * 1000 - (t % 1000);
  const q = zonedParts(guess, timeZone);
  const offMinutes = q.hour * 60 + q.minute;
  if (offMinutes !== 0) {
    guess += offMinutes < 12 * 60 ? -offMinutes * MINUTE : (24 * 60 - offMinutes) * MINUTE;
  }
  return guess;
}

/** UTC instant of local midnight for a calendar date (month 1-12) in `timeZone`. */
export function zonedDateStart(year: number, month: number, day: number, timeZone: string): number {
  const target = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  // Noon UTC ± 14 h covers every real-world UTC offset.
  for (let off = 0; off <= 14; off++) {
    for (const sign of off === 0 ? [1] : [-1, 1]) {
      const t = Date.UTC(year, month - 1, day, 12) + sign * off * HOUR;
      if (dayKey(t, timeZone) === target) return startOfZonedDay(t, timeZone);
    }
  }
  return Date.UTC(year, month - 1, day);
}

/** Local midnight of the day after the one starting at `dayStart`. */
export function nextZonedDay(dayStart: number, timeZone: string): number {
  return startOfZonedDay(dayStart + 36 * HOUR, timeZone);
}

export function parseTimeOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** True when `minute` (0–1439) lies in [start, end), wrapping past midnight when start > end. */
export function inDailyWindow(minute: number, startHHmm: string, endHHmm: string): boolean {
  const s = parseTimeOfDay(startHHmm);
  const e = parseTimeOfDay(endHHmm);
  if (s === e) return false;
  return s < e ? minute >= s && minute < e : minute >= s || minute < e;
}

export function serverTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}
