"use client";

import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";
import { useCoopData } from "@/components/app-shell/coop-data";
import { EventList } from "@/components/activity/event-list";
import {
  BatteryIndicator,
  ConnectivityBadge,
  DeviceIcon,
  RelativeTime,
} from "@/components/status/status";
import type { DeviceStatus } from "@/lib/domain/types";
import { DAY } from "@/lib/domain/time";
import { useEvents } from "@/hooks/use-events";
import { SensorCardFrame, StateReadout } from "./sensor-card-frame";

export function HubCard({ status }: { status: DeviceStatus }) {
  const { timeZone, deviceById } = useCoopData();
  const childIds = status.hub?.childIds ?? [];
  const children = childIds.map((id) => deviceById.get(id)).filter((d): d is DeviceStatus => Boolean(d));
  const history = useEvents({
    range: { kind: "relative", ms: 7 * DAY },
    devices: [status.device.id, ...childIds],
    types: ["device_offline", "device_online"],
    limit: 20,
  });

  return (
    <SensorCardFrame status={status} timeZone={timeZone}>
      <div className="grid gap-5 lg:grid-cols-[minmax(220px,280px)_1fr]">
        <StateReadout
          label="Hub"
          value={status.connectivity === "online" ? "Connected" : status.connectivity === "offline" ? "Offline" : "Unknown"}
          tone={status.connectivity === "online" ? "ok" : status.connectivity === "offline" ? "critical" : "neutral"}
          detail={`${status.hub?.childrenOnline ?? 0} of ${childIds.length} paired sensors reporting`}
        />
        <div className="min-w-0">
          <h3 className="mb-2 text-sm font-medium">Paired devices</h3>
          {children.length ? (
            <ul className="divide-y rounded-lg border">
              {children.map((c) => (
                <li key={c.device.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <DeviceIcon kind={c.device.kind} open={c.contact?.state === "open"} className="text-muted-foreground" />
                  <Link href={`#${c.device.id}`} className="min-w-0 flex-1 truncate hover:underline">
                    {c.device.name}
                  </Link>
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    <RelativeTime iso={c.lastSeenAt} timeZone={timeZone} />
                  </span>
                  <BatteryIndicator battery={c.battery} />
                  <ConnectivityBadge connectivity={c.connectivity} className="w-16 justify-end" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No devices are paired to this hub. Set a sensor&apos;s hub in Settings → Devices.
            </p>
          )}
        </div>
      </div>
      <div className="mt-5 border-t pt-4">
        <h3 className="mb-1 text-sm font-medium">Connectivity changes · 7 days</h3>
        {history.data ? (
          history.data.events.length ? (
            <EventList events={history.data.events} deviceById={deviceById} timeZone={timeZone} className="max-h-64 overflow-y-auto" />
          ) : (
            <p className="py-4 text-sm text-muted-foreground">No disconnections in the last 7 days.</p>
          )
        ) : (
          <Skeleton className="h-20" />
        )}
      </div>
    </SensorCardFrame>
  );
}
