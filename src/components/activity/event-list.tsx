"use client";

import Link from "next/link";
import {
  BatteryWarning,
  Bird,
  DoorClosed,
  DoorOpen,
  PawPrint,
  PersonStanding,
  Radar,
  ScanEye,
  Wifi,
  WifiOff,
  type LucideProps,
} from "lucide-react";
import type { CoopEvent, DeviceStatus } from "@/lib/domain/types";
import { dayKey } from "@/lib/domain/time";
import { EVENT_TYPE_META } from "@/lib/domain/events";
import { thumbnailUrl } from "@/lib/client/api";
import { formatClock, formatDayKey, formatDuration, formatFullDateTime } from "@/lib/format";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";

export function EventIcon({ event: e, ...props }: { event: CoopEvent } & LucideProps) {
  switch (e.type) {
    case "motion":
      return <Radar {...props} />;
    case "object_detected": {
      const label = e.details?.label;
      if (label === "bird") return <Bird {...props} />;
      if (label === "person") return <PersonStanding {...props} />;
      if (label === "cat" || label === "dog") return <PawPrint {...props} />;
      return <ScanEye {...props} />;
    }
    case "door_opened":
      return <DoorOpen {...props} />;
    case "door_closed":
      return <DoorClosed {...props} />;
    case "device_offline":
      return <WifiOff {...props} />;
    case "device_online":
      return <Wifi {...props} />;
    case "battery_low":
      return <BatteryWarning {...props} />;
  }
}

function EventRow({
  event,
  device,
  timeZone,
  showDevice,
  showThumbnail,
}: {
  event: CoopEvent;
  device?: DeviceStatus;
  timeZone: string;
  showDevice: boolean;
  showThumbnail: boolean;
}) {
  const duration =
    event.endTimestamp !== undefined
      ? event.endTimestamp
        ? formatDuration(Date.parse(event.endTimestamp) - Date.parse(event.timestamp))
        : "ongoing"
      : null;
  const deviceHref = device ? (device.device.kind === "camera" ? `/cameras/${device.device.id}` : `/sensors#${device.device.id}`) : null;

  return (
    <li className="flex items-start gap-3 py-2.5">
      <span
        className={cn(
          "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md bg-surface",
          event.severity === "critical" && "bg-crit/15 text-crit",
          event.severity === "warning" && "bg-warn/15 text-warn",
          event.severity === "info" && "text-muted-foreground",
        )}
      >
        <EventIcon event={event} className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug">{event.summary}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          {showDevice && (
            <>
              {deviceHref ? (
                <Link href={deviceHref} className="hover:text-foreground hover:underline">
                  {device!.device.name}
                </Link>
              ) : (
                <span>{event.deviceId}</span>
              )}
              <span aria-hidden>·</span>
            </>
          )}
          <span>{EVENT_TYPE_META[event.type].label}</span>
          {duration && (
            <>
              <span aria-hidden>·</span>
              <span>{duration}</span>
            </>
          )}
        </p>
      </div>
      {showThumbnail && event.details?.hasThumbnail && (
        // eslint-disable-next-line @next/next/no-img-element -- proxied media, not a static asset
        <img
          src={thumbnailUrl(event.id)}
          alt={`${event.details.label ?? "Detection"} thumbnail`}
          loading="lazy"
          className="hidden h-12 w-16 shrink-0 rounded border bg-surface object-cover sm:block"
        />
      )}
      <time
        dateTime={event.timestamp}
        title={formatFullDateTime(event.timestamp, timeZone)}
        className="shrink-0 pt-0.5 text-xs text-muted-foreground tabular"
      >
        {formatClock(event.timestamp, timeZone)}
      </time>
    </li>
  );
}

/** Chronological (newest-first) event list, optionally grouped by site-local day. */
export function EventList({
  events,
  deviceById,
  timeZone,
  showDevice = true,
  showThumbnails = false,
  groupByDay = true,
  className,
}: {
  events: CoopEvent[];
  deviceById: Map<string, DeviceStatus>;
  timeZone: string;
  showDevice?: boolean;
  showThumbnails?: boolean;
  groupByDay?: boolean;
  className?: string;
}) {
  const now = useNow();
  const today = now ? dayKey(now, timeZone) : null;
  const yesterday = now ? dayKey(now - 86_400_000, timeZone) : null;

  const groups: { key: string; events: CoopEvent[] }[] = [];
  for (const e of events) {
    const key = groupByDay ? dayKey(Date.parse(e.timestamp), timeZone) : "all";
    const last = groups[groups.length - 1];
    if (last?.key === key) last.events.push(e);
    else groups.push({ key, events: [e] });
  }

  return (
    <div className={className}>
      {groups.map((g) => (
        <section key={g.key}>
          {groupByDay && (
            <h3 className="sticky top-0 z-[1] bg-card/95 py-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase backdrop-blur">
              {g.key === today ? "Today" : g.key === yesterday ? "Yesterday" : formatDayKey(g.key)}
            </h3>
          )}
          <ul className="divide-y divide-border">
            {g.events.map((e) => (
              <EventRow
                key={e.id}
                event={e}
                device={deviceById.get(e.deviceId)}
                timeZone={timeZone}
                showDevice={showDevice}
                showThumbnail={showThumbnails}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
