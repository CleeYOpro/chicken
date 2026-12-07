"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, ListFilter, Loader2, RotateCcw, Tags } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCoopData } from "@/components/app-shell/coop-data";
import { PageHeader } from "@/components/app-shell/page-header";
import { EventFrequencyChart } from "@/components/charts/event-frequency-chart";
import { StatePanel } from "@/components/status/status";
import { api } from "@/lib/client/api";
import { EVENT_CATEGORY_LABEL, EVENT_TYPE_META, RANGE_PRESETS, categoryOf, isEventType } from "@/lib/domain/events";
import { nextZonedDay, zonedDateStart } from "@/lib/domain/time";
import { EVENT_CATEGORIES, EVENT_TYPES, type CoopEvent, type EventType } from "@/lib/domain/types";
import { formatFullDateTime } from "@/lib/format";
import { useEvents, resolveRange, type RangeSpec } from "@/hooks/use-events";
import { EventList } from "./event-list";
import { MultiSelectFilter, RangePicker, rangeLabel, type PresetId, type RangeSelection } from "./activity-filters";

const PAGE = 200;
const SWATCH: Record<(typeof EVENT_CATEGORIES)[number], string> = {
  motion: "bg-chart-1",
  door: "bg-chart-2",
  connectivity: "bg-chart-3",
  battery: "bg-chart-4",
};

function parseRange(sp: URLSearchParams): RangeSelection {
  const from = sp.get("from");
  const to = sp.get("to");
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
    return { fromKey: from, toKey: to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : from };
  }
  const r = sp.get("range");
  return { preset: RANGE_PRESETS.some((p) => p.id === r) ? (r as PresetId) : "24h" };
}

function toSpec(r: RangeSelection, timeZone: string): RangeSpec {
  if ("preset" in r) return { kind: "relative", ms: RANGE_PRESETS.find((p) => p.id === r.preset)!.ms };
  const [fy, fm, fd] = r.fromKey.split("-").map(Number);
  const [ty, tm, td] = r.toKey.split("-").map(Number);
  const from = zonedDateStart(fy, fm, fd, timeZone);
  const to = nextZonedDay(zonedDateStart(ty, tm, td, timeZone), timeZone) - 1;
  return { kind: "absolute", from, to };
}

function csv(events: CoopEvent[], names: Map<string, string>, timeZone: string): string {
  const esc = (v: string | number | undefined | null) => {
    const s = v === undefined || v === null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["timestamp_utc", "local_time", "device_id", "device", "type", "severity", "summary", "duration_s", "label", "score", "source"];
  const rows = events.map((e) => [
    e.timestamp,
    formatFullDateTime(e.timestamp, timeZone),
    e.deviceId,
    names.get(e.deviceId) ?? e.deviceId,
    e.type,
    e.severity,
    e.summary,
    e.endTimestamp ? Math.round((Date.parse(e.endTimestamp) - Date.parse(e.timestamp)) / 1000) : "",
    e.details?.label,
    e.details?.score,
    e.source,
  ]);
  return [header, ...rows].map((r) => r.map(esc).join(",")).join("\n");
}

export function ActivityPage() {
  const sp = useSearchParams();
  const { devices: statuses, deviceById, timeZone } = useCoopData();
  const [range, setRange] = useState<RangeSelection>(() => parseRange(sp));
  const [devices, setDevices] = useState<string[]>(() => sp.get("device")?.split(",").filter(Boolean) ?? []);
  const [types, setTypes] = useState<EventType[]>(() => (sp.get("type")?.split(",") ?? []).filter(isEventType));
  const [limit, setLimit] = useState(PAGE);
  const [exporting, setExporting] = useState(false);

  // Keep the URL shareable without triggering a navigation.
  useEffect(() => {
    const q = new URLSearchParams();
    if ("preset" in range) {
      if (range.preset !== "24h") q.set("range", range.preset);
    } else {
      q.set("from", range.fromKey);
      q.set("to", range.toKey);
    }
    if (devices.length) q.set("device", devices.join(","));
    if (types.length) q.set("type", types.join(","));
    const qs = q.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [range, devices, types]);

  const spec = useMemo(() => ({ range: toSpec(range, timeZone), devices, types, limit }), [range, timeZone, devices, types, limit]);
  const events = useEvents(spec);
  const data = events.data;

  const deviceOptions = statuses.map((d) => ({ value: d.device.id, label: d.device.name, group: d.device.kind === "camera" ? "Cameras" : "Sensors" }));
  const typeOptions = EVENT_TYPES.map((t) => ({ value: t, label: EVENT_TYPE_META[t].label, group: EVENT_CATEGORY_LABEL[categoryOf(t)] }));
  const filtered = devices.length > 0 || types.length > 0 || !("preset" in range && range.preset === "24h");

  const categoryCounts = EVENT_CATEGORIES.map((c) => ({
    c,
    n: data ? EVENT_TYPES.filter((t) => categoryOf(t) === c).reduce((s, t) => s + data.counts[t], 0) : 0,
  }));

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { from, to } = resolveRange(spec.range);
      const res = await api.events({ from, to, devices, types, limit: 5000 });
      const names = new Map(statuses.map((d) => [d.device.id, d.device.name]));
      const blob = new Blob([csv(res.events, names, timeZone)], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `coopcontrol-events-${from.toISOString().slice(0, 10)}-to-${to.toISOString().slice(0, 10)}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      if (res.truncated) toast.warning(`Exported the latest ${res.events.length} of ${res.total} events`);
    } catch (err) {
      toast.error(`Export failed: ${(err as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader title="Activity" description={`Event timeline · ${rangeLabel(range)}`} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <RangePicker
          value={range}
          onChange={(r) => {
            setRange(r);
            setLimit(PAGE);
          }}
        />
        <MultiSelectFilter
          label="Devices"
          icon={ListFilter}
          options={deviceOptions}
          selected={devices}
          onChange={(v) => {
            setDevices(v);
            setLimit(PAGE);
          }}
        />
        <MultiSelectFilter
          label="Event types"
          icon={Tags}
          options={typeOptions}
          selected={types}
          onChange={(v) => {
            setTypes(v.filter(isEventType));
            setLimit(PAGE);
          }}
        />
        {filtered && (
          <Button
            variant="ghost"
            size="sm"
            className="rounded-full"
            onClick={() => {
              setRange({ preset: "24h" });
              setDevices([]);
              setTypes([]);
              setLimit(PAGE);
            }}
          >
            <RotateCcw /> Reset
          </Button>
        )}
        <Button variant="secondary" size="sm" className="ml-auto rounded-full" onClick={exportCsv} disabled={exporting || !data}>
          {exporting ? <Loader2 className="animate-spin" /> : <Download />} Export CSV
        </Button>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="col-span-2 rounded-[22px] bg-card p-4 sm:col-span-1">
          <p className="text-xs text-muted-foreground">Events</p>
          <p className="mt-1 text-2xl font-semibold">{data ? data.total.toLocaleString() : "—"}</p>
        </div>
        {categoryCounts.map(({ c, n }) => (
          <div key={c} className="rounded-[22px] bg-card p-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`inline-block size-2.5 rounded-[3px] ${SWATCH[c]}`} aria-hidden />
              {EVENT_CATEGORY_LABEL[c]}
            </p>
            <p className="mt-1 text-2xl font-semibold">{data ? n.toLocaleString() : "—"}</p>
          </div>
        ))}
      </div>

      {data?.warnings.map((w) => (
        <p key={w} className="mb-3 rounded-2xl bg-warn/12 px-4 py-2 text-sm text-warn">
          {w}
        </p>
      ))}

      <div className="grid gap-4 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader>
            <CardTitle>Event frequency</CardTitle>
            <CardDescription>
              {data ? `Events per ${data.bucketSize}, stacked by category` : "Events per period, stacked by category"}
            </CardDescription>
          </CardHeader>
          <CardContent className={events.isLoading && data ? "opacity-60 transition-opacity" : undefined}>
            {data ? (
              <EventFrequencyChart buckets={data.buckets} bucketSize={data.bucketSize} timeZone={data.timeZone} />
            ) : events.error ? (
              <StatePanel title="Could not load events" description={events.error.message} />
            ) : (
              <Skeleton className="h-64 bg-surface" />
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Timeline</CardTitle>
            <CardDescription>
              {data
                ? data.truncated
                  ? `Newest ${data.events.length} of ${data.total.toLocaleString()} events`
                  : `${data.total.toLocaleString()} events, newest first`
                : "Newest first"}
            </CardDescription>
          </CardHeader>
          <CardContent className={events.isLoading && data ? "opacity-60 transition-opacity" : undefined}>
            {data ? (
              data.events.length ? (
                <>
                  <EventList
                    events={data.events}
                    deviceById={deviceById}
                    timeZone={timeZone}
                    showThumbnails
                    className="max-h-[640px] overflow-y-auto pr-1"
                  />
                  {data.truncated && (
                    <Button variant="secondary" className="mt-3 w-full rounded-full" onClick={() => setLimit((l) => l + PAGE)} disabled={events.isLoading}>
                      {events.isLoading ? <Loader2 className="animate-spin" /> : null} Load {Math.min(PAGE, data.total - data.events.length)} more
                    </Button>
                  )}
                </>
              ) : (
                <StatePanel title="No events match these filters" description="Try a longer range or clear the device and type filters." />
              )
            ) : events.error ? (
              <StatePanel title="Could not load events" description={events.error.message} />
            ) : (
              <Skeleton className="h-96 bg-surface" />
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
