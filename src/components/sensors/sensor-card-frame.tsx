"use client";

import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { DeviceStatus } from "@/lib/domain/types";
import { DEVICE_KIND_LABEL } from "@/lib/settings/schema";
import {
  BatteryIndicator,
  ConnectivityBadge,
  DeviceIcon,
  RelativeTime,
  SourceBadge,
} from "@/components/status/status";
import { cn } from "@/lib/utils";

/** Shared header for every sensor card: identity, connectivity, battery, source and last report. */
export function SensorCardFrame({
  status,
  timeZone,
  children,
  className,
}: {
  status: DeviceStatus;
  timeZone: string;
  children: ReactNode;
  className?: string;
}) {
  const d = status.device;
  return (
    <Card id={d.id} className={cn("scroll-mt-20", className)}>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface">
            <DeviceIcon kind={d.kind} open={status.contact?.state === "open"} className="size-4.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold">{d.name}</h2>
            <p className="truncate text-xs text-muted-foreground">
              {DEVICE_KIND_LABEL[d.kind]}
              {d.location ? ` · ${d.location}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <ConnectivityBadge connectivity={status.connectivity} />
            {status.battery && <BatteryIndicator battery={status.battery} />}
            <SourceBadge source={status.source} />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Last report <RelativeTime iso={status.lastSeenAt} timeZone={timeZone} fallback="never" />
          {status.note ? ` · ${status.note}` : ""}
        </p>
        {status.problem && <p className="text-xs text-warn">{status.problem}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Big current-state readout used at the top of each sensor card. */
export function StateReadout({
  label,
  value,
  tone = "neutral",
  detail,
}: {
  label: string;
  value: ReactNode;
  tone?: "ok" | "warning" | "critical" | "neutral" | "info";
  detail?: ReactNode;
}) {
  return (
    <div className="rounded-lg bg-surface p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-3xl font-semibold tracking-tight",
          tone === "warning" && "text-warn",
          tone === "critical" && "text-crit",
          tone === "info" && "text-primary",
          tone === "ok" && "text-foreground",
        )}
      >
        {value}
      </p>
      {detail && <div className="mt-1 text-xs text-muted-foreground">{detail}</div>}
    </div>
  );
}
