"use client";

import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { useCoopData } from "@/components/app-shell/coop-data";
import { EventList } from "@/components/activity/event-list";
import { DoorTimeline } from "@/components/charts/door-timeline";
import { RelativeTime, StatePanel } from "@/components/status/status";
import type { DeviceStatus } from "@/lib/domain/types";
import { DAY } from "@/lib/domain/time";
import { doorOpenIntervals, totalDuration } from "@/lib/domain/events";
import { formatClock, formatDuration } from "@/lib/format";
import { useEvents } from "@/hooks/use-events";
import { useNow } from "@/hooks/use-now";
import { SensorCardFrame, StateReadout } from "./sensor-card-frame";

const RANGE = 7 * DAY;

export function ContactSensorCard({ status }: { status: DeviceStatus }) {
  const { timeZone, deviceById, settings } = useCoopData();
  const now = useNow();
  const history = useEvents({ range: { kind: "relative", ms: RANGE }, devices: [status.device.id], limit: 1000 });
  const state = status.contact?.state ?? "unknown";
  const changedAt = status.contact?.lastChangedAt;

  const range = history.data ? { from: Date.parse(history.data.range.from), to: Date.parse(history.data.range.to) } : null;
  const todayIntervals =
    history.data && now ? doorOpenIntervals(history.data.events, now - DAY, now) : [];
  const doorEvents = history.data?.events.filter((e) => e.type === "door_opened" || e.type === "door_closed") ?? [];

  return (
    <SensorCardFrame status={status} timeZone={timeZone}>
      <div className="grid gap-5 lg:grid-cols-[minmax(220px,280px)_1fr]">
        <div className="space-y-3">
          <StateReadout
            label="Door"
            value={state === "open" ? "Open" : state === "closed" ? "Closed" : "Unknown"}
            tone={state === "open" ? "warning" : state === "closed" ? "ok" : "neutral"}
            detail={
              changedAt ? (
                <>
                  {state === "open" ? "Opened" : "Closed"} at {formatClock(changedAt, timeZone)} ·{" "}
                  <RelativeTime iso={changedAt} timeZone={timeZone} />
                </>
              ) : (
                "No state change recorded"
              )
            }
          />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Openings (24 h)</dt>
              <dd className="mt-1 text-lg font-semibold">{history.data ? todayIntervals.filter((i) => now && i.start > now - DAY).length : "—"}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Open time (24 h)</dt>
              <dd className="mt-1 text-lg font-semibold">{history.data ? formatDuration(totalDuration(todayIntervals)) : "—"}</dd>
            </div>
          </dl>
          {settings && (
            <p className="text-xs text-muted-foreground">
              Curfew {settings.thresholds.curfewStart}–{settings.thresholds.curfewEnd}: an alert is raised if the door stays open
              longer than {settings.thresholds.curfewGraceMinutes} min in that window.
            </p>
          )}
        </div>

        <div className="min-w-0 space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-medium">
            Opening & closing history · 7 days
          </h3>
          {history.data && range && now && settings ? (
            <DoorTimeline
              events={history.data.events}
              from={range.from}
              to={range.to}
              now={now}
              timeZone={timeZone}
              curfewStart={settings.thresholds.curfewStart}
              curfewEnd={settings.thresholds.curfewEnd}
            />
          ) : history.error ? (
            <StatePanel title="History unavailable" description={history.error.message} />
          ) : (
            <Skeleton className="h-52" />
          )}
        </div>
      </div>

      <div className="mt-5 border-t pt-4">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-medium">Recent state changes</h3>
          <Link href={`/activity?device=${status.device.id}&range=7d`} className="text-xs text-primary hover:underline">
            Full history
          </Link>
        </div>
        {history.data ? (
          doorEvents.length || history.data.events.length ? (
            <EventList
              events={history.data.events.slice(0, 8)}
              deviceById={deviceById}
              timeZone={timeZone}
              showDevice={false}
              className="max-h-72 overflow-y-auto"
            />
          ) : (
            <p className="py-4 text-sm text-muted-foreground">No state changes in the last 7 days.</p>
          )
        ) : (
          <Skeleton className="h-24" />
        )}
      </div>
    </SensorCardFrame>
  );
}

