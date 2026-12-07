"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { doorOpenIntervals, totalDuration, zonedDays } from "@/lib/domain/events";
import { parseTimeOfDay } from "@/lib/domain/time";
import type { CoopEvent } from "@/lib/domain/types";
import { formatClock, formatDayKey, formatDuration } from "@/lib/format";

/**
 * Door-open history as one 24-hour track per day (newest first). Open
 * intervals are blue blocks; the curfew window is a recessive band so a
 * late-night opening stands out.
 */
export function DoorTimeline({
  events,
  from,
  to,
  now,
  timeZone,
  curfewStart,
  curfewEnd,
}: {
  events: CoopEvent[];
  from: number;
  to: number;
  now: number;
  timeZone: string;
  curfewStart: string;
  curfewEnd: string;
}) {
  const intervals = doorOpenIntervals(events, from, Math.min(to, now));
  const days = zonedDays(from, to, timeZone).reverse();
  const cs = (parseTimeOfDay(curfewStart) / 1440) * 100;
  const ce = (parseTimeOfDay(curfewEnd) / 1440) * 100;
  const curfewBands = cs > ce ? [[cs, 100], [0, ce]] : [[cs, ce]];

  return (
    <div className="space-y-1.5">
      {days.map((day) => {
        const span = day.end - day.start;
        const segments = intervals
          .filter((i) => i.end > day.start && i.start < day.end)
          .map((i) => ({ ...i, s: Math.max(i.start, day.start), e: Math.min(i.end, day.end) }));
        const openMs = totalDuration(segments.map((s) => ({ start: s.s, end: s.e, ongoing: s.ongoing })));
        const nowPct = now >= day.start && now < day.end ? ((now - day.start) / span) * 100 : null;
        const openings = segments.filter((s) => s.start >= day.start).length;

        return (
          <div key={day.key} className="grid grid-cols-[76px_1fr_64px] items-center gap-3 text-xs">
            <span className="truncate text-muted-foreground">{formatDayKey(day.key)}</span>
            <div className="relative h-5 overflow-hidden rounded bg-surface" role="img" aria-label={`${formatDayKey(day.key)}: open ${openings} times, ${formatDuration(openMs)} total`}>
              {curfewBands.map(([a, b]) => (
                <span key={a} className="absolute inset-y-0 bg-white/[0.035]" style={{ left: `${a}%`, width: `${b - a}%` }} />
              ))}
              {[25, 50, 75].map((p) => (
                <span key={p} className="absolute inset-y-0 w-px bg-white/[0.06]" style={{ left: `${p}%` }} />
              ))}
              {segments.map((s) => {
                const left = ((s.s - day.start) / span) * 100;
                const width = ((s.e - s.s) / span) * 100;
                return (
                  <Tooltip key={s.s}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className="absolute inset-y-0.5 min-w-[3px] rounded-[2px] bg-chart-1 outline-none hover:brightness-125 focus-visible:ring-2 focus-visible:ring-ring"
                        style={{ left: `${left}%`, width: `${width}%` }}
                        aria-label={`Open ${formatClock(s.s, timeZone)} to ${s.ongoing ? "now" : formatClock(s.e, timeZone)}`}
                      />
                    </TooltipTrigger>
                    <TooltipContent>
                      Open {formatClock(s.start, timeZone)} – {s.ongoing ? "now" : formatClock(s.end, timeZone)} ·{" "}
                      {formatDuration(s.end - s.start)}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
              {nowPct !== null && (
                <span className="absolute inset-y-0 w-0.5 bg-foreground/70" style={{ left: `${nowPct}%` }} aria-hidden />
              )}
            </div>
            <span className="text-right tabular text-muted-foreground" title={`${openings} openings`}>
              {formatDuration(openMs)}
            </span>
          </div>
        );
      })}
      <div className="grid grid-cols-[76px_1fr_64px] gap-3 pt-1 text-[11px] text-muted-foreground">
        <span />
        <div className="flex justify-between tabular">
          {[["12a", "12 AM"], ["6a", "6 AM"], ["12p", "12 PM"], ["6p", "6 PM"], ["12a", "12 AM"]].map(([short, long], i) => (
            <span key={i}>
              <span className="sm:hidden">{short}</span>
              <span className="hidden sm:inline">{long}</span>
            </span>
          ))}
        </div>
        <span className="text-right">open</span>
      </div>
      <p className="flex items-center gap-3 pt-1 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-[2px] bg-chart-1" /> Door open
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-4 rounded-[2px] bg-white/10" /> Curfew {curfewStart}–{curfewEnd}
        </span>
      </p>
    </div>
  );
}
