import "server-only";
import type { FrigateEnv } from "@/lib/server/env";

/**
 * Read-only Frigate NVR HTTP client.
 * https://docs.frigate.video/integrations/api
 *
 * Supports both the unauthenticated internal port (5000) and the
 * authenticated port (8971, Frigate 0.14+) via FRIGATE_USERNAME/PASSWORD.
 * The session token obtained from /api/login is held in server memory only.
 */

export interface FrigateCameraStats {
  camera_fps: number;
  process_fps: number;
  detection_fps: number;
  skipped_fps?: number;
}

export interface FrigateStats {
  cameras?: Record<string, FrigateCameraStats>;
  service?: { version?: string; uptime?: number };
  [key: string]: unknown;
}

export interface FrigateConfig {
  cameras: Record<string, { enabled?: boolean; detect?: { enabled?: boolean } }>;
}

export interface FrigateEvent {
  id: string;
  camera: string;
  label: string;
  sub_label?: string | [string, number] | null;
  start_time: number;
  end_time: number | null;
  top_score?: number | null;
  data?: { top_score?: number; score?: number };
  zones?: string[];
  has_snapshot?: boolean;
  has_clip?: boolean;
}

export class FrigateError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "FrigateError";
  }
}

export class FrigateClient {
  private token: string | null = null;
  private loggingIn: Promise<void> | null = null;

  constructor(
    private readonly cfg: FrigateEnv,
    private readonly timeoutMs: number,
  ) {}

  get baseUrl() {
    return this.cfg.baseUrl;
  }

  private get usesAuth() {
    return Boolean(this.cfg.username && this.cfg.password);
  }

  private async login(): Promise<void> {
    if (!this.usesAuth) return;
    this.loggingIn ??= (async () => {
      try {
        const res = await fetch(`${this.cfg.baseUrl}/api/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user: this.cfg.username, password: this.cfg.password }),
          cache: "no-store",
          signal: AbortSignal.timeout(this.timeoutMs),
        });
        if (!res.ok) throw new FrigateError(`Login failed (HTTP ${res.status}) — check FRIGATE_USERNAME/FRIGATE_PASSWORD`, res.status);
        const cookie = res.headers.getSetCookie().find((c) => c.startsWith("frigate_token="));
        const token = cookie?.match(/^frigate_token=([^;]+)/)?.[1];
        if (!token) throw new FrigateError("Login succeeded but no frigate_token cookie was returned");
        this.token = token;
      } finally {
        this.loggingIn = null;
      }
    })();
    return this.loggingIn;
  }

  /**
   * Issue a GET. `streaming` requests only time out while waiting for headers,
   * so a long-lived MJPEG body is not cut off.
   */
  private async request(path: string, opts: { signal?: AbortSignal; streaming?: boolean } = {}, retried = false): Promise<Response> {
    if (this.usesAuth && !this.token) await this.login();

    // Normal requests: the timeout covers headers and body. Streams: headers only.
    const headerTimeout = new AbortController();
    const timer = opts.streaming
      ? setTimeout(() => headerTimeout.abort(new DOMException("timeout", "TimeoutError")), this.timeoutMs)
      : undefined;
    const timeoutSignal = opts.streaming ? headerTimeout.signal : AbortSignal.timeout(this.timeoutMs);
    const signal = opts.signal ? AbortSignal.any([opts.signal, timeoutSignal]) : timeoutSignal;

    let res: Response;
    try {
      res = await fetch(`${this.cfg.baseUrl}${path}`, {
        method: "GET",
        headers: this.token ? { Cookie: `frigate_token=${this.token}` } : undefined,
        cache: "no-store",
        signal,
      });
    } catch (err) {
      const e = err as Error & { cause?: { code?: string } };
      if (timeoutSignal.aborted) throw new FrigateError(`Timed out after ${this.timeoutMs} ms`);
      if (opts.signal?.aborted) throw err;
      throw new FrigateError(e.cause?.code ? `Connection failed (${e.cause.code})` : "Connection failed");
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 401 && this.usesAuth && !retried) {
      this.token = null;
      return this.request(path, opts, true);
    }
    if (res.status === 401 || res.status === 403) {
      throw new FrigateError(this.usesAuth ? "Not authorised" : "Frigate requires login — set FRIGATE_USERNAME and FRIGATE_PASSWORD", res.status);
    }
    if (!res.ok) throw new FrigateError(`HTTP ${res.status}`, res.status);
    return res;
  }

  private async json<T>(path: string): Promise<T> {
    const res = await this.request(path);
    try {
      return (await res.json()) as T;
    } catch {
      throw new FrigateError("Unexpected response (not JSON) — is FRIGATE_URL the Frigate base URL?");
    }
  }

  async version(): Promise<string> {
    const res = await this.request("/api/version");
    return (await res.text()).trim();
  }

  async stats(): Promise<Record<string, FrigateCameraStats>> {
    const s = await this.json<FrigateStats>("/api/stats");
    if (s.cameras) return s.cameras;
    // Frigate < 0.12 placed camera stats at the top level.
    const out: Record<string, FrigateCameraStats> = {};
    for (const [k, v] of Object.entries(s)) {
      if (v && typeof v === "object" && "camera_fps" in (v as object)) out[k] = v as FrigateCameraStats;
    }
    return out;
  }

  config() {
    return this.json<FrigateConfig>("/api/config");
  }

  events(opts: { cameras: string[]; after: number; before: number; limit: number }) {
    const params = new URLSearchParams({
      cameras: opts.cameras.join(","),
      after: String(Math.floor(opts.after / 1000)),
      before: String(Math.ceil(opts.before / 1000)),
      limit: String(opts.limit),
      include_thumbnails: "0",
    });
    return this.json<FrigateEvent[]>(`/api/events?${params.toString()}`);
  }

  latestFrame(camera: string, height?: number) {
    const q = height ? `?h=${Math.round(height)}` : "";
    return this.request(`/api/${encodeURIComponent(camera)}/latest.jpg${q}`);
  }

  async eventThumbnail(eventId: string) {
    const id = encodeURIComponent(eventId);
    try {
      return await this.request(`/api/events/${id}/thumbnail.jpg`);
    } catch (err) {
      // Frigate 0.14+ stores thumbnails as WebP.
      if (err instanceof FrigateError && err.status === 404) return this.request(`/api/events/${id}/thumbnail.webp`);
      throw err;
    }
  }

  /** Frigate's MJPEG debug stream. The caller's signal ends the upstream request. */
  mjpeg(camera: string, opts: { fps: number; height: number; signal: AbortSignal }) {
    const params = new URLSearchParams({ fps: String(opts.fps), h: String(opts.height) });
    return this.request(`/api/${encodeURIComponent(camera)}?${params.toString()}`, { signal: opts.signal, streaming: true });
  }
}

const clients = new Map<string, FrigateClient>();

export function getFrigateClient(cfg: FrigateEnv, timeoutMs: number): FrigateClient {
  const key = `${cfg.baseUrl}|${cfg.username ?? ""}|${timeoutMs}`;
  let c = clients.get(key);
  if (!c) {
    c = new FrigateClient(cfg, timeoutMs);
    clients.set(key, c);
  }
  return c;
}
