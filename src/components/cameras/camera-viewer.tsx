"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ExternalLink, Maximize } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { DeviceStatus } from "@/lib/domain/types";
import { ConnectivityBadge, RelativeTime } from "@/components/status/status";
import { CameraFrame } from "./camera-frame";

/**
 * Large camera viewer in a dialog: arrow keys / buttons cycle cameras,
 * "Fullscreen" hands the frame to the browser's Fullscreen API.
 */
export function CameraViewer({
  cameras,
  openId,
  onOpenChange,
  timeZone,
}: {
  cameras: DeviceStatus[];
  openId: string | null;
  onOpenChange: (id: string | null) => void;
  timeZone: string;
}) {
  const index = cameras.findIndex((c) => c.device.id === openId);
  const cam = index >= 0 ? cameras[index] : null;

  const step = (delta: number) => {
    if (!cameras.length || index < 0) return;
    onOpenChange(cameras[(index + delta + cameras.length) % cameras.length].device.id);
  };

  return (
    <Dialog open={Boolean(cam)} onOpenChange={(o) => !o && onOpenChange(null)}>
      <DialogContent
        className="max-w-[min(1200px,calc(100vw-2rem))] gap-3 p-3 sm:max-w-[min(1200px,calc(100vw-2rem))] sm:p-4"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        {cam && <ViewerBody key={cam.device.id} cam={cam} timeZone={timeZone} onStep={step} multiple={cameras.length > 1} />}
      </DialogContent>
    </Dialog>
  );
}

function ViewerBody({
  cam,
  timeZone,
  onStep,
  multiple,
}: {
  cam: DeviceStatus;
  timeZone: string;
  onStep: (d: number) => void;
  multiple: boolean;
}) {
  const frameBox = useRef<HTMLDivElement>(null);
  const canStream = Boolean(cam.camera?.streamAvailable);
  const [mode, setMode] = useState<"snapshot" | "stream">("snapshot");
  const effectiveMode = canStream ? mode : "snapshot";

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pr-8">
        <DialogTitle className="text-base">{cam.device.name}</DialogTitle>
        <ConnectivityBadge connectivity={cam.connectivity} />
        <DialogDescription className="text-xs">
          {cam.device.location || cam.device.group} · last frame{" "}
          <RelativeTime iso={cam.camera?.lastFrameAt} timeZone={timeZone} fallback="unknown" />
        </DialogDescription>
      </div>
      <div ref={frameBox} className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
        <CameraFrame status={cam} timeZone={timeZone} height={1080} refreshMs={2000} mode={effectiveMode} fit="contain" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {multiple && (
          <>
            <Button variant="outline" size="sm" onClick={() => onStep(-1)} aria-label="Previous camera">
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" onClick={() => onStep(1)} aria-label="Next camera">
              <ChevronRight />
            </Button>
          </>
        )}
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={effectiveMode}
          onValueChange={(v) => v && setMode(v as "snapshot" | "stream")}
        >
          <ToggleGroupItem value="snapshot">Snapshot · 2 s</ToggleGroupItem>
          <ToggleGroupItem value="stream" disabled={!canStream} title={canStream ? undefined : "Live stream needs Frigate in live mode"}>
            Live stream
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void frameBox.current?.requestFullscreen?.().catch(() => {})}
          >
            <Maximize /> Fullscreen
          </Button>
          <Button variant="secondary" size="sm" asChild>
            <Link href={`/cameras/${cam.device.id}`}>
              Details <ExternalLink />
            </Link>
          </Button>
        </div>
      </div>
    </>
  );
}
