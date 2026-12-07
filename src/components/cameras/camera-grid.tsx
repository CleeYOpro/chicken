"use client";

import { useState } from "react";
import Link from "next/link";
import { Expand } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DeviceStatus } from "@/lib/domain/types";
import { ConnectivityBadge, RelativeTime } from "@/components/status/status";
import { cn } from "@/lib/utils";
import { CameraFrame } from "./camera-frame";
import { CameraViewer } from "./camera-viewer";

export function CameraTile({
  cam,
  timeZone,
  refreshMs,
  onExpand,
  dense = false,
}: {
  cam: DeviceStatus;
  timeZone: string;
  refreshMs: number;
  onExpand: () => void;
  dense?: boolean;
}) {
  return (
    <article
      className={cn(
        "group overflow-hidden rounded-[22px] bg-card",
        cam.connectivity === "offline" && "ring-1 ring-crit/40",
      )}
    >
      <div className="relative aspect-video">
        <CameraFrame status={cam} timeZone={timeZone} height={dense ? 240 : 360} refreshMs={refreshMs} />
        <Button
          variant="secondary"
          size="icon-sm"
          onClick={onExpand}
          aria-label={`Expand ${cam.device.name}`}
          className="absolute right-2 bottom-2 bg-black/60 text-white opacity-90 hover:bg-black/80 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
        >
          <Expand />
        </Button>
      </div>
      <div className={cn("flex items-center gap-3", dense ? "px-3 py-2" : "px-4 py-3")}>
        <div className="min-w-0 flex-1">
          <Link href={`/cameras/${cam.device.id}`} className="block truncate text-sm font-medium hover:underline">
            {cam.device.name}
          </Link>
          {!dense && (
            <p className="truncate text-xs text-muted-foreground">
              {cam.problem ?? (
                <>
                  {cam.device.location || cam.device.group} · frame{" "}
                  <RelativeTime iso={cam.camera?.lastFrameAt} timeZone={timeZone} fallback="unknown" />
                </>
              )}
            </p>
          )}
        </div>
        <ConnectivityBadge connectivity={cam.connectivity} />
      </div>
    </article>
  );
}

export function CameraGrid({
  cameras,
  timeZone,
  refreshMs,
  dense = false,
  className,
}: {
  cameras: DeviceStatus[];
  timeZone: string;
  refreshMs: number;
  dense?: boolean;
  className?: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <>
      <div className={cn("grid gap-3 sm:grid-cols-2", dense ? "xl:grid-cols-3 2xl:grid-cols-5" : "xl:grid-cols-3", className)}>
        {cameras.map((cam) => (
          <CameraTile
            key={cam.device.id}
            cam={cam}
            timeZone={timeZone}
            refreshMs={refreshMs}
            dense={dense}
            onExpand={() => setOpenId(cam.device.id)}
          />
        ))}
      </div>
      <CameraViewer cameras={cameras} openId={openId} onOpenChange={setOpenId} timeZone={timeZone} />
    </>
  );
}
