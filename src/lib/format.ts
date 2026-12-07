/**
 * Display formatting. All times are shown in the site's time zone so the
 * dashboard reads the same from any device.
 */

const cache = new Map<string, Intl.DateTimeFormat>();

function fmt(timeZone: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${timeZone}|${JSON.stringify(opts)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(undefined, { timeZone, ...opts });
    cache.set(key, f);
  }
  return f;
}

export function formatClock(iso: string | number, timeZone: string): string {
  return fmt(timeZone, { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function formatClockSeconds(iso: string | number, timeZone: string): string {
  return fmt(timeZone, { hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(iso));
}

export function formatDateTime(iso: string | number, timeZone: string): string {
  return fmt(timeZone, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

export function formatFullDateTime(iso: string | number, timeZone: string): string {
  return fmt(timeZone, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

/** "Fri, Dec 4" for a YYYY-MM-DD key (interpreted as a calendar date, no shifting). */
export function formatDayKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return fmt("UTC", { weekday: "short", month: "short", day: "numeric" }).format(Date.UTC(y, m - 1, d, 12));
}

export function formatShortDayKey(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return fmt("UTC", { month: "short", day: "numeric" }).format(Date.UTC(y, m - 1, d, 12));
}

/** "6 AM" style hour labels for chart axes. */
export function formatHour(iso: string | number, timeZone: string): string {
  return fmt(timeZone, { hour: "numeric" }).format(new Date(iso));
}

export function formatRelative(iso: string | number, now: number): string {
  const diff = now - new Date(iso).getTime();
  const abs = Math.abs(diff);
  const future = diff < 0;
  if (abs < 45_000) return future ? "in a moment" : "just now";
  const units: [number, string][] = [
    [86_400_000, "d"],
    [3_600_000, "h"],
    [60_000, "min"],
  ];
  for (const [ms, label] of units) {
    if (abs >= ms) {
      const v = Math.round(abs / ms);
      return future ? `in ${v} ${label}` : `${v} ${label} ago`;
    }
  }
  return "just now";
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

export function compactNumber(n: number): string {
  return new Intl.NumberFormat(undefined, { notation: n >= 10_000 ? "compact" : "standard" }).format(n);
}
