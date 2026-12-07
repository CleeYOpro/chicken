"use client";

import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
  Cctv,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  DoorClosed,
  DoorOpen,
  OctagonAlert,
  Radar,
  Router,
  TriangleAlert,
  type LucideProps,
} from "lucide-react";
import type { BatteryReading, Connectivity, DataSource, DeviceKind, HealthLevel } from "@/lib/domain/types";
import { formatFullDateTime, formatRelative } from "@/lib/format";
import { useNow } from "@/hooks/use-now";

export type Tone = "ok" | "warning" | "critical" | "neutral" | "info";

const DOT: Record<Tone, string> = {
  ok: "bg-ok",
  warning: "bg-warn",
  critical: "bg-crit",
  neutral: "bg-muted-foreground/60",
  info: "bg-primary",
};

const TEXT: Record<Tone, string> = {
  ok: "text-ok",
  warning: "text-warn",
  critical: "text-crit",
  neutral: "text-muted-foreground",
  info: "text-primary",
};

export function toneText(t: Tone) {
  return TEXT[t];
}

export function StatusDot({ tone, className, label }: { tone: Tone; className?: string; label?: string }) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("inline-block size-2 shrink-0 rounded-full", DOT[tone], className)}
    />
  );
}

export function connectivityTone(c: Connectivity): Tone {
  return c === "online" ? "ok" : c === "offline" ? "critical" : "neutral";
}

export function ConnectivityBadge({ connectivity, className }: { connectivity: Connectivity; className?: string }) {
  const label = connectivity === "online" ? "Online" : connectivity === "offline" ? "Offline" : "Unknown";
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs font-medium", className)}>
      <StatusDot tone={connectivityTone(connectivity)} />
      <span className={connectivity === "online" ? "text-foreground/90" : TEXT[connectivityTone(connectivity)]}>{label}</span>
    </span>
  );
}

export function batteryTone(b: BatteryReading | null): Tone {
  if (!b) return "neutral";
  return b.level === "critical" ? "critical" : b.level === "low" ? "warning" : b.level === "ok" ? "ok" : "neutral";
}

export function BatteryIndicator({ battery, className }: { battery: BatteryReading | null; className?: string }) {
  if (!battery || battery.percent === null) {
    return <span className={cn("text-xs text-muted-foreground", className)}>—</span>;
  }
  const Icon =
    battery.level === "critical"
      ? BatteryWarning
      : battery.level === "low"
        ? BatteryLow
        : battery.percent > 60
          ? BatteryFull
          : BatteryMedium;
  const tone = batteryTone(battery);
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-xs font-medium tabular", className)}
      title={battery.level === "ok" ? "Battery OK" : `Battery ${battery.level}`}
    >
      <Icon className={cn("size-4", TEXT[tone])} aria-hidden />
      <span className={battery.level === "ok" ? "text-foreground/90" : TEXT[tone]}>{battery.percent}%</span>
      {battery.level !== "ok" && <span className="sr-only">battery {battery.level}</span>}
    </span>
  );
}

export function healthTone(level: HealthLevel): Tone {
  return level === "ok" ? "ok" : level === "warning" ? "warning" : level === "critical" ? "critical" : "neutral";
}

const HEALTH_LABEL: Record<HealthLevel, string> = {
  ok: "Operational",
  warning: "Degraded",
  critical: "Attention required",
  unknown: "Unknown",
};

export function HealthIcon({ level, className }: { level: HealthLevel; className?: string }) {
  const Icon = level === "ok" ? CircleCheck : level === "warning" ? TriangleAlert : level === "critical" ? OctagonAlert : CircleHelp;
  return <Icon className={cn("size-4", TEXT[healthTone(level)], className)} aria-hidden />;
}

export function HealthBadge({ level, className }: { level: HealthLevel; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
        level === "ok" && "border-ok/30 bg-ok/10",
        level === "warning" && "border-warn/30 bg-warn/10",
        level === "critical" && "border-crit/40 bg-crit/10",
        level === "unknown" && "border-border bg-muted",
        className,
      )}
    >
      <HealthIcon level={level} className="size-3.5" />
      {HEALTH_LABEL[level]}
    </span>
  );
}

export function healthLabel(level: HealthLevel) {
  return HEALTH_LABEL[level];
}

const SOURCE_LABEL: Partial<Record<DataSource, string>> = {
  home_assistant: "Home Assistant",
  frigate: "Frigate",
  none: "No data source",
};

/** Integration a reading came from. Nothing is shown for the built-in simulator. */
export function SourceBadge({ source, className }: { source: DataSource; className?: string }) {
  const label = SOURCE_LABEL[source];
  if (!label) return null;
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-md border border-border px-1.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      {label}
    </span>
  );
}

export function RelativeTime({
  iso,
  timeZone,
  fallback = "—",
  className,
}: {
  iso: string | null | undefined;
  timeZone: string;
  fallback?: string;
  className?: string;
}) {
  const now = useNow();
  if (!iso) return <span className={cn("text-muted-foreground", className)}>{fallback}</span>;
  return (
    <time dateTime={iso} title={formatFullDateTime(iso, timeZone)} className={className}>
      {now === null ? "…" : formatRelative(iso, now)}
    </time>
  );
}

export function DeviceIcon({
  kind,
  open,
  className,
  ...props
}: { kind: DeviceKind; open?: boolean } & LucideProps) {
  const Icon: ComponentType<LucideProps> =
    kind === "camera" ? Cctv : kind === "contact_sensor" ? (open ? DoorOpen : DoorClosed) : kind === "motion_sensor" ? Radar : Router;
  return <Icon className={cn("size-4", className)} aria-hidden {...props} />;
}

export function StatePanel({
  icon: Icon = CircleAlert,
  title,
  description,
  action,
  tone = "neutral",
  className,
}: {
  icon?: ComponentType<LucideProps>;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center",
        className,
      )}
    >
      <Icon className={cn("size-6", TEXT[tone])} aria-hidden />
      <p className="text-sm font-medium">{title}</p>
      {description && <div className="max-w-md text-sm text-muted-foreground">{description}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
