"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCoopData } from "@/components/app-shell/coop-data";
import { SnapshotGate } from "@/components/app-shell/snapshot-gate";
import { EventList } from "@/components/activity/event-list";
import { ActivityBarChart } from "@/components/charts/activity-bar-chart";
import { ConnectivityBadge, RelativeTime, SourceBadge, StatePanel } from "@/components/status/status";
import type { DeviceStatus } from "@/lib/domain/types";
import { DAY } from "@/lib/domain/time";
import { formatFullDateTime } from "@/lib/format";
import { useEvents } from "@/hooks/use-events";
import { CameraFrame } from "./camera-frame";

export function CameraDetail({ deviceId }: { deviceId: string }) {
  return (
    <SnapshotGate>
      {(data) => {
        const cameras = data.devices.filter((d) => d.device.kind === "camera");
        const cam = cameras.find((c) => c.device.id === deviceId);
        if (!cam) {
          return (
            <StatePanel
              icon={SearchX}
              title="Camera not found"
              description={`No enabled camera with id "${deviceId}". It may have been renamed or disabled in Settings.`}
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link href="/cameras">Back to cameras</Link>
                </Button>
              }
            />
          );
        }
        return <CameraDetailView cam={cam} cameras={cameras} />;
      }}
    </SnapshotGate>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right">{children}</dd>
    </div>
  );
}

function CameraDetailView({ cam, cameras }: { cam: DeviceStatus; cameras: DeviceStatus[] }) {
  const { timeZone, deviceById } = useCoopData();
  const [mode, setMode] = useState<"snapshot" | "stream">("snapshot");
  const [range, setRange] = useState<"24h" | "7d">("24h");
  const frameBox = useRef<HTMLDivElement>(null);
  const canStream = Boolean(cam.camera?.streamAvailable);
  const index = cameras.indexOf(cam);
  const prev = cameras[(index - 1 + cameras.length) % cameras.length];
  const next = cameras[(index + 1) % cameras.length];

  const history = useEvents({
    range: { kind: "relative", ms: range === "24h" ? DAY : 7 * DAY },
    devices: [cam.device.id],
    limit: 200,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/cameras">
            <ArrowLeft /> Cameras
          </Link>
        </Button>
        <h1 className="text-xl font-semibold tracking-tight">{cam.device.name}</h1>
        <ConnectivityBadge connectivity={cam.connectivity} />
        <SourceBadge source={cam.source} />
        {cameras.length > 1 && (
          <div className="ml-auto flex gap-1">
            <Button variant="outline" size="sm" asChild>
              <Link href={`/cameras/${prev.device.id}`} aria-label={`Previous: ${prev.device.name}`}>
                <ChevronLeft /> {prev.device.name}
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/cameras/${next.device.id}`} aria-label={`Next: ${next.device.name}`}>
                {next.device.name} <ChevronRight />
              </Link>
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-2 lg:col-span-2">
          <div ref={frameBox} className="relative aspect-video overflow-hidden rounded-xl bg-black ring-1 ring-foreground/10">
            <CameraFrame
              status={cam}
              timeZone={timeZone}
              height={1080}
              refreshMs={2000}
              mode={canStream ? mode : "snapshot"}
              fit="contain"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={canStream ? mode : "snapshot"}
              onValueChange={(v) => v && setMode(v as "snapshot" | "stream")}
            >
              <ToggleGroupItem value="snapshot">Snapshot · 2 s</ToggleGroupItem>
              <ToggleGroupItem value="stream" disabled={!canStream}>
                Live stream
              </ToggleGroupItem>
            </ToggleGroup>
            <Button variant="outline" size="sm" onClick={() => void frameBox.current?.requestFullscreen?.().catch(() => {})}>
              <Maximize /> Fullscreen
            </Button>
            {!canStream && (
              <span className="text-xs text-muted-foreground">
                {cam.source !== "frigate"
                  ? "Live streaming is available once Frigate is connected."
                  : cam.connectivity !== "online"
                    ? "Live stream unavailable while the camera is not receiving frames."
                    : "Live stream unavailable."}
              </span>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <Card size="sm">
            <CardHeader>
              <CardTitle>Connection</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y divide-border">
                <Row label="Status">
                  <ConnectivityBadge connectivity={cam.connectivity} />
                </Row>
                <Row label="Last frame">
                  {cam.camera?.lastFrameAt ? (
                    <span title={formatFullDateTime(cam.camera.lastFrameAt, timeZone)}>
                      <RelativeTime iso={cam.camera.lastFrameAt} timeZone={timeZone} />
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Unknown</span>
                  )}
                </Row>
                <Row label="Frame rate">{cam.camera?.fps !== null && cam.camera?.fps !== undefined ? `${cam.camera.fps} fps` : "—"}</Row>
                <Row label="Object detection">
                  {cam.camera?.detectEnabled === null || cam.camera?.detectEnabled === undefined ? "—" : cam.camera.detectEnabled ? "Enabled" : "Disabled"}
                </Row>
                <Row label="Frigate camera">
                  <code className="text-xs">{cam.device.frigate.cameraName || "not mapped"}</code>
                </Row>
                <Row label="Location">{cam.device.location || "—"}</Row>
                <Row label="Group">{cam.device.group}</Row>
              </dl>
              {cam.problem && <p className="mt-2 text-xs text-warn">{cam.problem}</p>}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">Detections per hour</CardTitle>
            <CardDescription>Last 24 hours</CardDescription>
          </CardHeader>
          <CardContent>
            <DetectionsChart deviceId={cam.device.id} />
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">Event history</CardTitle>
            <CardDescription>
              {history.data
                ? `${history.data.total} events${history.data.truncated ? ` (showing latest ${history.data.events.length})` : ""}`
                : "Detections and connectivity changes"}
            </CardDescription>
            <CardAction>
              <ToggleGroup type="single" variant="outline" size="sm" value={range} onValueChange={(v) => v && setRange(v as "24h" | "7d")}>
                <ToggleGroupItem value="24h">24 h</ToggleGroupItem>
                <ToggleGroupItem value="7d">7 d</ToggleGroupItem>
              </ToggleGroup>
            </CardAction>
          </CardHeader>
          <CardContent className="max-h-[480px] overflow-y-auto">
            {history.data ? (
              history.data.events.length ? (
                <EventList events={history.data.events} deviceById={deviceById} timeZone={timeZone} showDevice={false} showThumbnails />
              ) : (
                <StatePanel title="No events in this period" />
              )
            ) : history.error ? (
              <StatePanel title="Event history unavailable" description={history.error.message} />
            ) : (
              <Skeleton className="h-40" />
            )}
            {history.data?.warnings.map((w) => (
              <p key={w} className="mt-2 text-xs text-warn">
                {w}
              </p>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function DetectionsChart({ deviceId }: { deviceId: string }) {
  const res = useEvents({ range: { kind: "relative", ms: DAY }, devices: [deviceId], types: ["object_detected"], bucket: "hour", limit: 1 });
  if (res.error && !res.data) return <StatePanel title="Unavailable" description={res.error.message} />;
  if (!res.data) return <Skeleton className="h-56" />;
  return (
    <ActivityBarChart
      buckets={res.data.buckets}
      bucketSize={res.data.bucketSize}
      timeZone={res.data.timeZone}
      valueKey="motion"
      seriesLabel="Detections"
    />
  );
}
