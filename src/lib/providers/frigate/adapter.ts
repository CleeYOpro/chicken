import "server-only";
import type { DeviceConfig } from "@/lib/settings/schema";
import type { CameraReading, CoopEvent } from "@/lib/domain/types";
import { PREDATOR_LABELS } from "@/lib/domain/events";
import type { FrigateCameraStats, FrigateConfig, FrigateEvent } from "./client";

/**
 * Mapping from Frigate stats/config/events to CoopControl models.
 * A camera counts as online when Frigate is receiving frames (camera_fps > 0).
 */

export function frigateCameraReading(
  stats: FrigateCameraStats,
  config: FrigateConfig | null,
  cameraName: string,
  now: number,
): { online: boolean; reading: CameraReading } {
  const online = (stats.camera_fps ?? 0) > 0;
  const cfg = config?.cameras?.[cameraName];
  return {
    online,
    reading: {
      streamAvailable: online,
      lastFrameAt: online ? new Date(now).toISOString() : null,
      fps: Math.round((stats.camera_fps ?? 0) * 10) / 10,
      detectEnabled: cfg?.detect?.enabled ?? null,
    },
  };
}

/** Frigate event ids are opaque strings; prefix them so thumbnails can be routed back. */
export const FRIGATE_EVENT_PREFIX = "frigate:";

export function frigateEventToCoop(e: FrigateEvent, device: DeviceConfig): CoopEvent {
  const score = e.data?.top_score ?? e.top_score ?? e.data?.score ?? undefined;
  const sub = Array.isArray(e.sub_label) ? e.sub_label[0] : e.sub_label;
  const label = sub ? `${e.label} (${sub})` : e.label;
  const predator = PREDATOR_LABELS.has(e.label);
  const pct = score !== undefined ? ` (${Math.round(score * 100)}%)` : "";
  return {
    id: `${FRIGATE_EVENT_PREFIX}${e.id}`,
    deviceId: device.id,
    type: "object_detected",
    timestamp: new Date(e.start_time * 1000).toISOString(),
    endTimestamp: e.end_time ? new Date(e.end_time * 1000).toISOString() : null,
    severity: predator ? "warning" : "info",
    summary: `${label[0]?.toUpperCase()}${label.slice(1)} detected${pct}${predator ? " — possible predator" : ""}`,
    source: "frigate",
    details: {
      label: e.label,
      score: score !== undefined ? Math.round(score * 100) / 100 : undefined,
      zones: e.zones ?? [],
      hasThumbnail: true,
    },
  };
}
