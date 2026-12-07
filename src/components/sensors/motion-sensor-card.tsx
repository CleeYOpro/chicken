"use client";

import { useState } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCoopData } from "@/components/app-shell/coop-data";
import { EventList } from "@/components/activity/event-list";
import { ActivityBarChart } from "@/components/charts/activity-bar-chart";
import { RelativeTime, StatePanel } from "@/components/status/status";
import type { DeviceStatus } from "@/lib/domain/types";
import { DAY } from "@/lib/domain/time";
import { formatClock, formatShortDayKey } from "@/lib/format";
import { useEvents } from "@/hooks/use-events";
import { SensorCardFrame, StateReadout } from "./sensor-card-frame";

export function MotionSensorCard({ status }: { status: DeviceStatus }) {
  const { timeZone, deviceById } = useCoopData();
  const [range, setRange] = useState<"24h" | "7d">("24h");
  const activity = useEvents({
    range: { kind: "relative", ms: range === "24h" ? DAY : 7 * DAY },
    devices: [status.device.id],
    bucket: range === "24h" ? "hour" : "day",
    limit: 12,
  });
  const detected = status.motion?.detected;
  const last = status.motion?.lastTriggeredAt;
  const triggers = activity.data?.counts.motion;
  const peak = activity.data?.buckets.reduce((m, b) => (b.motion > m.motion ? b : m), activity.data.buckets[0]);

  return (
    <SensorCardFrame status={status} timeZone={timeZone}>
      <div className="grid gap-5 lg:grid-cols-[minmax(220px,280px)_1fr]">
        <div className="space-y-3">
          <StateReadout
            label="Motion"
            value={detected === true ? "Detected" : detected === false ? "Clear" : "Unknown"}
            tone={detected ? "info" : detected === false ? "ok" : "neutral"}
            detail={
              last ? (
                <>
                  Last triggered {formatClock(last, timeZone)} · <RelativeTime iso={last} timeZone={timeZone} />
                </>
              ) : (
                "No trigger recorded"
              )
            }
          />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Triggers ({range})</dt>
              <dd className="mt-1 text-lg font-semibold">{triggers ?? "—"}</dd>
            </div>
            <div className="rounded-lg border p-3">
              <dt className="text-xs text-muted-foreground">Busiest {range === "24h" ? "hour" : "day"}</dt>
              <dd className="mt-1 truncate text-lg font-semibold">
                {peak && peak.motion > 0 ? (range === "24h" ? formatClock(peak.start, timeZone) : formatShortDayKey(peak.key)) : "—"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="min-w-0">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              Motion activity
            </h3>
            <ToggleGroup type="single" variant="outline" size="sm" value={range} onValueChange={(v) => v && setRange(v as "24h" | "7d")}>
              <ToggleGroupItem value="24h">24 h</ToggleGroupItem>
              <ToggleGroupItem value="7d">7 d</ToggleGroupItem>
            </ToggleGroup>
          </div>
          {activity.data ? (
            <ActivityBarChart
              buckets={activity.data.buckets}
              bucketSize={activity.data.bucketSize}
              timeZone={activity.data.timeZone}
              valueKey="motion"
              seriesLabel="Triggers"
              className={activity.isLoading ? "opacity-60" : undefined}
            />
          ) : activity.error ? (
            <StatePanel title="Activity unavailable" description={activity.error.message} />
          ) : (
            <Skeleton className="h-56" />
          )}
        </div>
      </div>

      <div className="mt-5 border-t pt-4">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-medium">Recent triggers</h3>
          <Link href={`/activity?device=${status.device.id}`} className="text-xs text-primary hover:underline">
            Full history
          </Link>
        </div>
        {activity.data ? (
          activity.data.events.length ? (
            <EventList
              events={activity.data.events.slice(0, 8)}
              deviceById={deviceById}
              timeZone={timeZone}
              showDevice={false}
              className="max-h-72 overflow-y-auto"
            />
          ) : (
            <p className="py-4 text-sm text-muted-foreground">No motion in this period.</p>
          )
        ) : (
          <Skeleton className="h-24" />
        )}
      </div>
    </SensorCardFrame>
  );
}
