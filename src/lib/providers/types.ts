import "server-only";
import type { CoopEvent, DataMode, EventQuery, IntegrationStatus, SystemSnapshot } from "@/lib/domain/types";

/**
 * The contract every data provider implements. Route handlers only talk to
 * this interface; they never know whether readings come from the simulator
 * or from Home Assistant / Frigate.
 *
 * Providers are READ-ONLY with respect to hardware: nothing here can switch,
 * arm, open or reconfigure a device.
 */
export interface CoopProvider {
  readonly mode: DataMode;

  /** Current state of every enabled device, plus health and recent events. */
  getSnapshot(): Promise<SystemSnapshot>;

  /** Events in [from, to], unsorted. Integration problems are returned as warnings, not thrown. */
  getEvents(query: EventQuery): Promise<{ events: CoopEvent[]; warnings: string[] }>;

  /** Most recent still frame for a camera. */
  getCameraFrame(deviceId: string, opts: { height?: number }): Promise<MediaResult>;

  /** Proxied MJPEG stream. Providers without live video throw ProviderError(501). */
  openCameraStream(deviceId: string, opts: { height?: number; fps?: number; signal: AbortSignal }): Promise<MediaResult>;

  /** Thumbnail for a camera detection event (event.details.hasThumbnail). */
  getEventThumbnail(eventId: string): Promise<MediaResult>;

  /** Integration health. With probe=true, actively test each configured integration. */
  getIntegrationStatus(opts: { probe: boolean }): Promise<IntegrationStatus[]>;
}

export interface MediaResult {
  body: BodyInit;
  contentType: string;
  capturedAt: string | null;
  simulated: boolean;
}

/** An error with an HTTP status the route handler can pass straight through. */
export class ProviderError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly detail?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
