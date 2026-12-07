"use client";

import { useState } from "react";
import { Bar, BarChart, BarStack, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartColumn, Table2 } from "lucide-react";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EVENT_CATEGORY_LABEL } from "@/lib/domain/events";
import { EVENT_CATEGORIES, type BucketSize, type EventBucket } from "@/lib/domain/types";
import { formatHour, formatShortDayKey } from "@/lib/format";
import { axisTicks, bucketLabel } from "./activity-bar-chart";

/** Categorical slots in fixed order (validated palette: blue, orange, aqua, yellow). */
const config = {
  motion: { label: EVENT_CATEGORY_LABEL.motion, color: "var(--chart-1)" },
  door: { label: EVENT_CATEGORY_LABEL.door, color: "var(--chart-2)" },
  connectivity: { label: EVENT_CATEGORY_LABEL.connectivity, color: "var(--chart-3)" },
  battery: { label: EVENT_CATEGORY_LABEL.battery, color: "var(--chart-4)" },
} satisfies ChartConfig;

/**
 * Stacked event frequency by category. Colours follow the category, never
 * its rank, so filtering never repaints a series. A table view carries the
 * same numbers for anyone who can't rely on colour.
 */
export function EventFrequencyChart({
  buckets,
  bucketSize,
  timeZone,
}: {
  buckets: EventBucket[];
  bucketSize: BucketSize;
  timeZone: string;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const ticks = axisTicks(buckets, bucketSize, timeZone);
  const present = EVENT_CATEGORIES.filter((c) => buckets.some((b) => b[c] > 0));

  return (
    <div>
      <div className="mb-2 flex justify-end">
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={view}
          onValueChange={(v) => v && setView(v as "chart" | "table")}
          aria-label="Display as"
        >
          <ToggleGroupItem value="chart" aria-label="Chart view">
            <ChartColumn className="size-3.5" />
          </ToggleGroupItem>
          <ToggleGroupItem value="table" aria-label="Table view">
            <Table2 className="size-3.5" />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {view === "chart" ? (
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <BarChart data={buckets} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} barCategoryGap="18%">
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
                const b = buckets.find((d) => d.start === v);
                return b ? formatShortDayKey(b.key) : "";
              }}
            />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tickMargin={4} />
            <ChartTooltip
              cursor={{ fill: "rgba(255,255,255,0.04)" }}
              content={
                <ChartTooltipContent
                  labelFormatter={(_, payload) => {
                    const p = payload?.[0]?.payload as EventBucket | undefined;
                    return p ? `${bucketLabel(p, bucketSize, timeZone)} · ${p.total} total` : "";
                  }}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <BarStack radius={[4, 4, 0, 0]}>
              {(present.length ? present : EVENT_CATEGORIES).map((c) => (
                <Bar
                  key={c}
                  dataKey={c}
                  fill={`var(--color-${c})`}
                  stroke="var(--card)"
                  strokeWidth={1}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              ))}
            </BarStack>
          </BarChart>
        </ChartContainer>
      ) : (
        <div className="max-h-64 overflow-auto rounded-lg border">
          <Table>
            <TableHeader className="sticky top-0 bg-card">
              <TableRow>
                <TableHead>{bucketSize === "hour" ? "Hour" : "Day"}</TableHead>
                {EVENT_CATEGORIES.map((c) => (
                  <TableHead key={c} className="text-right">
                    {EVENT_CATEGORY_LABEL[c]}
                  </TableHead>
                ))}
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="tabular">
              {[...buckets].reverse().map((b) => (
                <TableRow key={b.key}>
                  <TableCell className="whitespace-nowrap">{bucketLabel(b, bucketSize, timeZone)}</TableCell>
                  {EVENT_CATEGORIES.map((c) => (
                    <TableCell key={c} className="text-right">
                      {b[c]}
                    </TableCell>
                  ))}
                  <TableCell className="text-right font-medium">{b.total}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
