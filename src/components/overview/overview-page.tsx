"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BellRing, ChevronRight, Menu, RefreshCw, SlidersHorizontal, Star } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useCoopData } from "@/components/app-shell/coop-data";
import { SnapshotGate } from "@/components/app-shell/snapshot-gate";
import { IntegrationMiniStatus } from "@/components/app-shell/shell-status";
import { SectionTitle } from "@/components/app-shell/page-header";
import { CameraTile } from "@/components/cameras/camera-grid";
import { CameraViewer } from "@/components/cameras/camera-viewer";
import { EventList } from "@/components/activity/event-list";
import { ActivityBarChart } from "@/components/charts/activity-bar-chart";
import { HealthBadge, HealthIcon, RelativeTime, StatePanel } from "@/components/status/status";
import type { SystemResponse } from "@/lib/client/api";
import type { DeviceStatus } from "@/lib/domain/types";
import { DAY } from "@/lib/domain/time";
import { formatRelative } from "@/lib/format";
import { useEvents } from "@/hooks/use-events";
import { useNow } from "@/hooks/use-now";
import { cn } from "@/lib/utils";
import { DeviceTile } from "./device-tile";

type TabId = "favorites" | "all" | `group:${string}`;

function TilesSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4" aria-busy="true">
      {Array.from({ length: 8 }, (_, i) => (
        <Skeleton key={i} className="h-[112px] rounded-[22px] bg-card sm:h-[128px]" />
      ))}
    </div>
  );
}

export function OverviewPage() {
  const { settings } = useCoopData();
  const groups = settings?.groups ?? ["Coop outside"];
  const [tab, setTab] = useState<TabId | null>(null);
  const active: TabId = tab ?? (groups[0] ? `group:${groups[0]}` : "all");
  const tabs: { id: TabId; label: string }[] = [
    { id: "favorites", label: "Favorites" },
    { id: "all", label: "All Devices" },
    ...groups.map((g) => ({ id: `group:${g}` as TabId, label: g })),
  ];

  return (
    <>
      <div className="mb-5 flex items-center gap-3">
        <TabStrip tabs={tabs} active={active} onSelect={setTab} />
        <HomeMenu />
      </div>
      <SnapshotGate skeleton={<TilesSkeleton />}>{(data) => <HomeContent data={data} tab={active} />}</SnapshotGate>
    </>
  );
}

function TabStrip({ tabs, active, onSelect }: { tabs: { id: TabId; label: string }[]; active: TabId; onSelect: (t: TabId) => void }) {
  const stripRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    // Scroll only the strip (never the page), and only as far as needed to show the whole active tab.
    const strip = stripRef.current;
    const tab = activeRef.current;
    if (!strip || !tab) return;
    const s = strip.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    const pad = 16;
    const behavior: ScrollBehavior = mounted.current ? "smooth" : "instant";
    mounted.current = true;
    if (t.left < s.left + pad) strip.scrollBy({ left: t.left - s.left - pad, behavior });
    else if (t.right > s.right - pad) strip.scrollBy({ left: t.right - s.right + pad, behavior });
  }, [active]);

  return (
    <div
      ref={stripRef}
      role="tablist"
      aria-label="Device groups"
      className="no-scrollbar -mx-4 flex min-w-0 flex-1 items-baseline gap-6 overflow-x-auto px-4 sm:mx-0 sm:px-0"
    >
      {tabs.map((t) => {
        const selected = t.id === active;
        return (
          <button
            key={t.id}
            ref={selected ? activeRef : undefined}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(t.id)}
            className={cn(
              "shrink-0 py-1 text-[21px] leading-none whitespace-nowrap transition-colors sm:text-[23px]",
              selected ? "font-bold text-foreground" : "font-semibold text-[#8e8e93] hover:text-foreground/80",
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

function HomeMenu() {
  const { snapshot } = useCoopData();
  const now = useNow();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Menu"
          className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-card text-foreground hover:bg-accent"
        >
          <Menu className="size-5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="flex items-center justify-between gap-2">
          <span>System status</span>
          {snapshot.data && <HealthBadge level={snapshot.data.health.level} />}
        </DropdownMenuLabel>
        <div className="px-2 pb-2">
          <IntegrationMiniStatus />
          <p className="mt-2 text-xs text-muted-foreground">
            {snapshot.lastSuccessAt && now ? `Updated ${formatRelative(snapshot.lastSuccessAt, now)}` : "Connecting…"}
          </p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => snapshot.refresh()}>
          <RefreshCw /> Refresh now
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings#devices">
            <SlidersHorizontal /> Manage devices &amp; groups
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/settings#notifications">
            <BellRing /> Notifications
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function filterTab(devices: DeviceStatus[], tab: TabId): DeviceStatus[] {
  if (tab === "all") return devices;
  if (tab === "favorites") return devices.filter((d) => d.device.favorite);
  const group = tab.slice("group:".length);
  return devices.filter((d) => d.device.group === group);
}

function HomeContent({ data, tab }: { data: SystemResponse; tab: TabId }) {
  const { deviceById, intervals, timeZone } = useCoopData();
  const [viewing, setViewing] = useState<string | null>(null);
  const devices = [...data.devices].sort((a, b) => a.device.order - b.device.order);
  const shown = filterTab(devices, tab);
  const cameras = devices.filter((d) => d.device.kind === "camera");
  const activity = useEvents({ range: { kind: "relative", ms: DAY }, types: ["motion", "object_detected"], bucket: "hour", limit: 1 });

  return (
    <div className="space-y-8">
      {shown.length ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
          {shown.map((d) => (
            <DeviceTile key={d.device.id} status={d} timeZone={timeZone} onOpenCamera={setViewing} />
          ))}
        </div>
      ) : (
        <StatePanel
          icon={tab === "favorites" ? Star : undefined}
          title={tab === "favorites" ? "No favorites yet" : "No devices in this room"}
          description={
            <>
              {tab === "favorites" ? "Mark devices as favorites" : "Assign devices to this group"} in{" "}
              <Link href="/settings#devices" className="text-primary hover:underline">
                Settings → Devices
              </Link>
              .
            </>
          }
          className="rounded-[22px] border-white/10"
        />
      )}

      {/* Operational detail below the device grid */}
      <section>
        <SectionTitle>System status</SectionTitle>
        <div className="rounded-[22px] bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[17px] font-semibold">{data.health.headline}</p>
            <HealthBadge level={data.health.level} />
          </div>
          {data.health.issues.length > 0 && (
            <ul className="mt-3 space-y-2">
              {data.health.issues.slice(0, 6).map((issue) => (
                <li key={issue.code} className="flex items-start gap-2 text-sm">
                  <HealthIcon level={issue.level} className="mt-0.5 shrink-0" />
                  <span>{issue.message}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            {data.devices.filter((d) => d.connectivity === "online").length} of {data.devices.length} devices online · checked{" "}
            <RelativeTime iso={data.generatedAt} timeZone={timeZone} />
          </p>
        </div>
      </section>

      <section>
        <SectionTitle>Recent sensor activity</SectionTitle>
        <div className="rounded-[22px] bg-card p-4 sm:p-5">
          <p className="mb-3 text-xs text-muted-foreground">Motion-sensor triggers and camera detections per hour, last 24 hours</p>
          {activity.data ? (
            <ActivityBarChart
              buckets={activity.data.buckets}
              bucketSize={activity.data.bucketSize}
              timeZone={activity.data.timeZone}
              valueKey="motion"
              seriesLabel="Motion & detections"
            />
          ) : activity.error ? (
            <StatePanel title="Activity unavailable" description={activity.error.message} />
          ) : (
            <Skeleton className="h-56 bg-surface" />
          )}
        </div>
      </section>

      {cameras.length > 0 && (
        <section>
          <SectionTitle
            action={
              <Link href="/cameras" className="inline-flex items-center text-sm text-primary">
                All cameras <ChevronRight className="size-4" />
              </Link>
            }
          >
            Camera previews
          </SectionTitle>
          <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3 2xl:grid-cols-5">
            {cameras.map((cam) => (
              <div key={cam.device.id} className="w-[78%] shrink-0 snap-start sm:w-auto">
                <CameraTile cam={cam} timeZone={timeZone} refreshMs={intervals.frameMs} dense onExpand={() => setViewing(cam.device.id)} />
              </div>
            ))}
          </div>
        </section>
      )}

      <section>
        <SectionTitle
          action={
            <Link href="/activity" className="inline-flex items-center text-sm text-primary">
              Timeline <ChevronRight className="size-4" />
            </Link>
          }
        >
          Recent activity
        </SectionTitle>
        <div className="rounded-[22px] bg-card px-4 py-2 sm:px-5">
          {data.recentEvents.length ? (
            <EventList events={data.recentEvents.slice(0, 10)} deviceById={deviceById} timeZone={timeZone} groupByDay={false} />
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">No events in the last 24 hours</p>
          )}
        </div>
      </section>

      <CameraViewer cameras={cameras} openId={viewing} onOpenChange={setViewing} timeZone={timeZone} />
    </div>
  );
}
