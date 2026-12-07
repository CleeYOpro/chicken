"use client";

import { useEffect, useRef, useState } from "react";
import { ImageOff, Loader2, Unplug, VideoOff } from "lucide-react";
import type { DeviceStatus } from "@/lib/domain/types";
import { frameUrl, streamUrl } from "@/lib/client/api";
import { formatClockSeconds, formatRelative } from "@/lib/format";
import { useNow } from "@/hooks/use-now";
import { StatusDot, connectivityTone } from "@/components/status/status";
import { cn } from "@/lib/utils";

interface Frame {
  url: string;
  capturedAt: string | null;
}

/**
 * Camera still that refreshes in place. New frames are fetched off-screen and
 * swapped in only once loaded, so a failed refresh keeps the last good frame
 * (marked stale) instead of flashing an error. Refreshing pauses while the
 * tile is scrolled out of view or the tab is hidden.
 */
export function CameraFrame({
  status,
  timeZone,
  height = 360,
  refreshMs,
  mode = "snapshot",
  fit = "cover",
  showOverlay = true,
  className,
}: {
  status: DeviceStatus;
  timeZone: string;
  height?: number;
  refreshMs: number;
  mode?: "snapshot" | "stream";
  fit?: "cover" | "contain";
  showOverlay?: boolean;
  className?: string;
}) {
  const id = status.device.id;
  const unmapped = status.source === "none";
  const offline = status.connectivity === "offline";
  const [frame, setFrame] = useState<Frame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [streamFailed, setStreamFailed] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const currentUrl = useRef<string | null>(null);
  const now = useNow();

  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (unmapped || !visible || mode === "stream") return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const interval = offline ? Math.max(refreshMs, 30_000) : refreshMs;

    const load = async () => {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch(frameUrl(id, height, Date.now()), { signal: controller.signal, cache: "no-store" });
          if (!res.ok) {
            const body = await res.json().catch(() => null);
            throw new Error(body?.error ?? `HTTP ${res.status}`);
          }
          const blob = await res.blob();
          if (disposed) return;
          const url = URL.createObjectURL(blob);
          const previous = currentUrl.current;
          currentUrl.current = url;
          setFrame({ url, capturedAt: res.headers.get("x-captured-at") });
          setError(null);
          if (previous) setTimeout(() => URL.revokeObjectURL(previous), 2000);
        } catch (err) {
          if (!disposed && (err as Error).name !== "AbortError") setError((err as Error).message);
        }
      }
      if (!disposed) timer = setTimeout(load, interval);
    };
    void load();
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, height, refreshMs, visible, mode, offline, unmapped]);

  useEffect(
    () => () => {
      if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    },
    [],
  );

  const useStream = mode === "stream" && !streamFailed && !unmapped;
  const lastFrameAt = frame?.capturedAt ?? status.camera?.lastFrameAt ?? null;

  return (
    <div ref={container} className={cn("relative h-full w-full overflow-hidden bg-surface", className)}>
      {useStream ? (
        // eslint-disable-next-line @next/next/no-img-element -- MJPEG stream proxied by /api
        <img
          src={streamUrl(id, height)}
          alt={`${status.device.name} live stream`}
          onError={() => setStreamFailed(true)}
          className={cn("h-full w-full", fit === "cover" ? "object-cover" : "object-contain")}
        />
      ) : frame ? (
        // eslint-disable-next-line @next/next/no-img-element -- blob URL of a proxied frame
        <img
          src={frame.url}
          alt={`${status.device.name} latest frame`}
          className={cn(
            "h-full w-full transition-opacity",
            fit === "cover" ? "object-cover" : "object-contain",
            offline && "opacity-40 grayscale",
          )}
        />
      ) : unmapped ? (
        <Placeholder icon={Unplug} title="Not connected" detail={status.problem} />
      ) : error ? (
        <Placeholder icon={ImageOff} title="No frame available" detail={error} />
      ) : (
        <div className="flex h-full items-center justify-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading frame" />
        </div>
      )}

      {showOverlay && (
        <>
          <div className="pointer-events-none absolute top-2 left-2 flex items-center gap-1.5">
            <span className="inline-flex h-6 items-center gap-1.5 rounded-md bg-black/60 px-2 text-[11px] font-medium text-white">
              <StatusDot tone={connectivityTone(status.connectivity)} />
              {useStream ? "Live" : status.connectivity === "online" ? "Snapshot" : status.connectivity === "offline" ? "Offline" : "Unknown"}
            </span>
          </div>
          {offline && frame && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
              <VideoOff className="size-5 text-crit" aria-hidden />
              <span className="text-xs font-medium text-white">Camera offline</span>
              {lastFrameAt && now && (
                <span className="text-[11px] text-white/70">Last frame {formatRelative(lastFrameAt, now)}</span>
              )}
            </div>
          )}
          {!useStream && frame && !offline && (
            <div className="pointer-events-none absolute bottom-2 left-2 inline-flex h-5 items-center gap-1 rounded bg-black/60 px-1.5 text-[10px] text-white/85 tabular">
              {error ? <span className="text-warn">Refresh failed · </span> : null}
              {lastFrameAt ? formatClockSeconds(lastFrameAt, timeZone) : "Frame time unknown"}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Placeholder({ icon: Icon, title, detail }: { icon: typeof ImageOff; title: string; detail?: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1.5 px-4 text-center">
      <Icon className="size-5 text-muted-foreground" aria-hidden />
      <span className="text-xs font-medium">{title}</span>
      {detail && <span className="line-clamp-2 max-w-xs text-[11px] text-muted-foreground">{detail}</span>}
    </div>
  );
}
