"use client";

import { useState } from "react";
import { Cctv, Info } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCoopData } from "@/components/app-shell/coop-data";
import { SnapshotGate } from "@/components/app-shell/snapshot-gate";
import { PageHeader } from "@/components/app-shell/page-header";
import { StatePanel } from "@/components/status/status";
import { CameraGrid } from "./camera-grid";

export function CamerasPage() {
  const { devices, intervals, timeZone, snapshot } = useCoopData();
  const [group, setGroup] = useState("all");
  const cameras = devices.filter((d) => d.device.kind === "camera");
  const groups = [...new Set(cameras.map((c) => c.device.group))];
  const shown = group === "all" ? cameras : cameras.filter((c) => c.device.group === group);
  const online = cameras.filter((c) => c.connectivity === "online").length;

  return (
    <>
      <PageHeader
        title="Cameras"
        description={snapshot.data ? `${cameras.length} configured · ${online} online · stills refresh every ${intervals.frameMs / 1000} s` : undefined}
        actions={
          groups.length > 1 && (
            <ToggleGroup type="single" variant="outline" size="sm" value={group} onValueChange={(v) => v && setGroup(v)}>
              <ToggleGroupItem value="all">All</ToggleGroupItem>
              {groups.map((g) => (
                <ToggleGroupItem key={g} value={g}>
                  {g}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )
        }
      />
      <SnapshotGate>
        {(data) => (
          <div className="space-y-4">
            {shown.length ? (
              <CameraGrid cameras={shown} timeZone={timeZone} refreshMs={intervals.frameMs} />
            ) : (
              <StatePanel icon={Cctv} title="No cameras configured" description="Add cameras in Settings → Devices." />
            )}
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {data.mode === "live"
                ? "Stills are proxied from Frigate through this server (credentials never reach the browser). Open a camera for its live MJPEG stream and detection history."
                : "Open a camera for its detection history. Live streaming is available once Frigate is connected in Settings."}
            </p>
          </div>
        )}
      </SnapshotGate>
    </>
  );
}
