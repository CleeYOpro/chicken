/**
 * Runtime domain models shared by providers (server) and the UI (client).
 * Everything here is plain JSON so it can cross the API boundary unchanged.
 * Timestamps are ISO-8601 strings in UTC.
 */
import type { DataMode, DeviceConfig } from "@/lib/settings/schema";

export type { DataMode, DeviceConfig, DeviceKind } from "@/lib/settings/schema";

/** Where a reading came from. "demo" readings are simulated and must be labelled as such. */
export type DataSource = "demo" | "home_assistant" | "frigate" | "none";

export type Connectivity = "online" | "offline" | "unknown";
export type HealthLevel = "ok" | "warning" | "critical" | "unknown";

export interface BatteryReading {
  percent: number | null;
  level: "ok" | "low" | "critical" | "unknown";
}

export interface CameraReading {
  /** True when the provider can serve a live (MJPEG) stream for this camera. */
  streamAvailable: boolean;
  /** When the most recent frame was captured, if known. */
  lastFrameAt: string | null;
  fps: number | null;
  detectEnabled: boolean | null;
}

export interface ContactReading {
  state: "open" | "closed" | "unknown";
  lastChangedAt: string | null;
}

export interface MotionReading {
  detected: boolean | null;
  lastTriggeredAt: string | null;
}

export interface HubReading {
  childIds: string[];
  childrenOnline: number;
}

export interface DeviceStatus {
  device: DeviceConfig;
  connectivity: Connectivity;
  /** Last time the device reported anything (heartbeat, state, frame). */
  lastSeenAt: string | null;
  battery: BatteryReading | null;
  camera?: CameraReading;
  contact?: ContactReading;
  motion?: MotionReading;
  hub?: HubReading;
  source: DataSource;
  /** Present when the provider could not read the device (unmapped, entity missing, request failed…). */
  problem?: string;
  /** Informational note, e.g. "Status inferred from paired sensors". */
  note?: string;
}

export const EVENT_TYPES = [
  "motion",
  "object_detected",
  "door_opened",
  "door_closed",
  "device_offline",
  "device_online",
  "battery_low",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_CATEGORIES = ["motion", "door", "connectivity", "battery"] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export type Severity = "info" | "warning" | "critical";

export interface CoopEvent {
  id: string;
  deviceId: string;
  type: EventType;
  /** Start of the event. */
  timestamp: string;
  /** End of the event when it has a duration (motion, object tracking). */
  endTimestamp?: string | null;
  severity: Severity;
  summary: string;
  source: DataSource;
  details?: {
    /** Object label for camera detections (bird, person, cat…). */
    label?: string;
    /** Detection confidence 0–1. */
    score?: number;
    batteryPercent?: number;
    zones?: string[];
    /** A thumbnail can be fetched from /api/events/{id}/thumbnail. */
    hasThumbnail?: boolean;
  };
}

export interface HealthIssue {
  level: "warning" | "critical";
  code: string;
  message: string;
  deviceId?: string;
}

export interface SystemHealth {
  level: HealthLevel;
  headline: string;
  issues: HealthIssue[];
}

export type IntegrationId = "home_assistant" | "frigate" | "demo";

export interface IntegrationStatus {
  id: IntegrationId;
  label: string;
  /** Required environment variables are present. */
  configured: boolean;
  /** Enabled in settings (live mode only). */
  enabled: boolean;
  /** Result of the most recent request; null when not attempted. */
  reachable: boolean | null;
  checkedAt: string | null;
  latencyMs?: number;
  version?: string;
  /** Host (and port) only; never includes credentials or paths. */
  target?: string;
  error?: string;
  /** Names of the environment variables this integration reads. */
  envVars: string[];
}

export interface SystemSnapshot {
  mode: DataMode;
  /** True whenever any reading in this payload is simulated. */
  simulated: boolean;
  generatedAt: string;
  siteName: string;
  timeZone: string;
  devices: DeviceStatus[];
  health: SystemHealth;
  integrations: IntegrationStatus[];
  /** Newest-first events from the last 24 hours (bounded). */
  recentEvents: CoopEvent[];
}

export interface EventQuery {
  from: Date;
  to: Date;
  deviceIds?: string[];
  types?: EventType[];
}

export type BucketSize = "hour" | "day";

export interface EventBucket {
  /** ISO start of the bucket. */
  start: string;
  /** Short stable key: ISO hour for hourly buckets, YYYY-MM-DD (site time zone) for daily. */
  key: string;
  total: number;
  motion: number;
  door: number;
  connectivity: number;
  battery: number;
}

export interface EventsResponse {
  mode: DataMode;
  simulated: boolean;
  generatedAt: string;
  timeZone: string;
  range: { from: string; to: string };
  bucketSize: BucketSize;
  buckets: EventBucket[];
  counts: Record<EventType, number>;
  total: number;
  /** Events newest-first, capped at `limit`. */
  events: CoopEvent[];
  truncated: boolean;
  /** Integration problems encountered while gathering events. */
  warnings: string[];
}
