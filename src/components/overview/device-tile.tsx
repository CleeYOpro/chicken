"use client";

import Link from "next/link";
import { Bell, Video } from "lucide-react";
import type { DeviceStatus } from "@/lib/domain/types";
import { DeviceIcon } from "@/components/status/status";
import { dayKey } from "@/lib/domain/time";
import { formatClock } from "@/lib/format";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";

const monthDay = new Map<string, Intl.DateTimeFormat>();

/** "11:38 AM" for today, "12/04 11:31 PM" otherwise — as in the phone app. */
function tileTime(iso: string, timeZone: string, now: number | null): string {
  if (now !== null && dayKey(Date.parse(iso), timeZone) === dayKey(now, timeZone)) return formatClock(iso, timeZone);
  let f = monthDay.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone, month: "2-digit", day: "2-digit" });
    monthDay.set(timeZone, f);
  }
  return `${f.format(new Date(iso))} ${formatClock(iso, timeZone)}`;
}

function statusLines(d: DeviceStatus, timeZone: string, now: number | null): { title: string; detail?: string; tone?: "muted" | "crit" } | null {
  if (d.source === "none") return { title: "Not connected", tone: "muted" };
  if (d.connectivity === "offline") return { title: "Offline", detail: d.lastSeenAt ? tileTime(d.lastSeenAt, timeZone, now) : undefined, tone: "crit" };
  if (d.contact) {
    const t = d.contact.state === "open" ? "Open" : d.contact.state === "closed" ? "Closed" : "Unknown";
    return { title: t, detail: d.contact.lastChangedAt ? tileTime(d.contact.lastChangedAt, timeZone, now) : undefined };
  }
  if (d.motion) {
    if (d.motion.detected) return { title: "Motion", detail: "Now" };
    return d.motion.lastTriggeredAt
      ? { title: "Triggered", detail: tileTime(d.motion.lastTriggeredAt, timeZone, now) }
      : { title: "No motion", tone: "muted" };
  }
  if (d.connectivity === "unknown") return { title: "Unknown", tone: "muted" };
  return null;
}

function BatteryPill({ percent, critical }: { percent: number; critical: boolean }) {
  return (
    <span className="mt-1.5 inline-flex items-center" title={`Battery ${percent}%`}>
      <span className="relative h-[11px] w-[22px] overflow-hidden rounded-[3px] bg-white/30">
        <span
          className={cn("absolute inset-y-0 left-0", critical ? "bg-crit" : "bg-[#ff4d5e]")}
          style={{ width: `${Math.max(14, percent)}%` }}
        />
      </span>
      <span className="ml-px h-[5px] w-[2px] rounded-r-sm bg-white/30" />
      <span className="sr-only">Battery low, {percent}%</span>
    </span>
  );
}

/**
 * Home-screen device tile, modelled on the phone app: glyph and state at the
 * top, name at the bottom, a blue camera button for cameras and a bell for
 * the hub. The whole tile links to the device; the round button has its own action.
 */
export function DeviceTile({
  status,
  timeZone,
  onOpenCamera,
}: {
  status: DeviceStatus;
  timeZone: string;
  onOpenCamera?: (id: string) => void;
}) {
  const now = useNow();
  const d = status.device;
  const lines = statusLines(status, timeZone, now);
  const href = d.kind === "camera" ? `/cameras/${d.id}` : `/sensors#${d.id}`;
  const lowBattery = status.battery && (status.battery.level === "low" || status.battery.level === "critical");
  const hasCornerButton = d.kind === "camera" || d.kind === "hub";

  return (
    <div className="relative flex min-h-[112px] flex-col justify-between rounded-[22px] bg-card p-4 transition-colors hover:bg-accent sm:min-h-[128px] sm:p-5">
      <div className={cn("flex items-start gap-3", hasCornerButton && "pr-12")}>
        <DeviceIcon
          kind={d.kind}
          open={status.contact?.state === "open"}
          strokeWidth={1.6}
          className={cn(
            "size-8 shrink-0 sm:size-9",
            d.kind === "camera" ? "text-glyph-camera" : "text-glyph-sensor",
            status.connectivity === "offline" && "opacity-50",
          )}
        />
        {lines && (
          <div className="min-w-0 leading-tight">
            <p
              className={cn(
                "truncate text-[15px] font-semibold",
                lines.tone === "muted" && "text-muted-foreground",
                lines.tone === "crit" && "text-crit",
              )}
            >
              {lines.title}
            </p>
            {lines.detail && <p className="mt-0.5 truncate text-[13px] text-muted-foreground tabular">{lines.detail}</p>}
          </div>
        )}
      </div>

      <div className="mt-4">
        <Link
          href={href}
          className="block truncate text-[16px] leading-tight outline-none after:absolute after:inset-0 after:rounded-[22px] focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {d.name}
        </Link>
        {lowBattery && <BatteryPill percent={status.battery!.percent ?? 0} critical={status.battery!.level === "critical"} />}
      </div>

      {d.kind === "camera" && (
        <button
          type="button"
          onClick={() => onOpenCamera?.(d.id)}
          aria-label={`View ${d.name}`}
          className={cn(
            "absolute top-3 right-3 z-10 flex size-11 items-center justify-center rounded-full text-white transition-transform active:scale-95",
            status.connectivity === "online" ? "bg-primary hover:brightness-110" : "bg-white/15",
          )}
        >
          <Video className="size-5" strokeWidth={2} />
        </button>
      )}
      {d.kind === "hub" && (
        <Link
          href="/settings#notifications"
          aria-label="Notification settings"
          className="absolute top-3 right-3 z-10 flex size-11 items-center justify-center rounded-full bg-white/15 text-white/80 hover:bg-white/20"
        >
          <Bell className="size-5" strokeWidth={1.75} />
        </Link>
      )}
    </div>
  );
}
