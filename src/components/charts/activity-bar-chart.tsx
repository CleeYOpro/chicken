"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { BucketSize, EventBucket } from "@/lib/domain/types";
import { formatDateTime, formatDayKey, formatHour, formatShortDayKey } from "@/lib/format";
import { zonedParts } from "@/lib/domain/time";
import { cn } from "@/lib/utils";

type ValueKey = "total" | "motion" | "door" | "connectivity" | "battery";

export function bucketLabel(b: Pick<EventBucket, "start" | "key">, size: BucketSize, timeZone: string): string {
  if (size === "day") return formatDayKey(b.key);
  const end = Date.parse(b.start) + 3_600_000;
  return `${formatDateTime(b.start, timeZone)} – ${formatHour(end, timeZone)}`;
}

export function axisTicks(buckets: EventBucket[], size: BucketSize, timeZone: string): string[] | undefined {
  if (size === "day") return undefined;
  const step = buckets.length > 30 ? 12 : 6;
  return buckets.filter((b) => zonedParts(Date.parse(b.start), timeZone).hour % step === 0).map((b) => b.start);
}

/**
 * Single-series column chart of event counts per bucket (e.g. motion per
 * hour). One series, so no legend: the card title names it.
 */
export function ActivityBarChart({
  buckets,
  bucketSize,
  timeZone,
  valueKey = "motion",
  seriesLabel = "Events",
  color = "var(--chart-1)",
  className,
}: {
  buckets: EventBucket[];
  bucketSize: BucketSize;
  timeZone: string;
  valueKey?: ValueKey;
  seriesLabel?: string;
  color?: string;
  className?: string;
}) {
  const data = buckets.map((b) => ({ start: b.start, key: b.key, value: b[valueKey] }));
  const config = { value: { label: seriesLabel, color } } satisfies ChartConfig;
  const ticks = axisTicks(buckets, bucketSize, timeZone);

  return (
    <ChartContainer config={config} className={cn("aspect-auto h-56 w-full", className)}>
      <BarChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} barCategoryGap="18%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="start"
          ticks={ticks}
          tickLine={false}
          axisLine={{ stroke: "rgba(255,255,255,0.18)" }}
          tickMargin={8}
          minTickGap={12}
          tickFormatter={(v: string) => {
            if (bucketSize === "hour") return formatHour(v, timeZone);
            const b = data.find((d) => d.start === v);
            return b ? formatShortDayKey(b.key) : "";
          }}
        />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tickMargin={4} className="tabular" />
        <ChartTooltip
          cursor={{ fill: "rgba(255,255,255,0.04)" }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => {
                const p = payload?.[0]?.payload as { start: string; key: string } | undefined;
                return p ? bucketLabel(p, bucketSize, timeZone) : "";
              }}
            />
          }
        />
        <Bar dataKey="value" fill="var(--color-value)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ChartContainer>
  );
}
