import "server-only";
import type { HomeAssistantEnv } from "@/lib/server/env";

/**
 * Read-only Home Assistant REST client.
 * https://developers.home-assistant.io/docs/api/rest/
 *
 * Only GET endpoints are used. The long-lived access token stays on the
 * server; it is sent as a Bearer header on outbound requests only.
 */

export interface HaState {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed: string;
  last_updated: string;
  /** Added in HA 2024.3: updated whenever the device reports, even without a state change. */
  last_reported?: string;
}

/** With minimal_response, only the first entry of each series carries entity_id. */
export interface HaHistoryEntry {
  entity_id?: string;
  state: string;
  last_changed: string;
  last_updated?: string;
}

export interface HaConfig {
  version: string;
  location_name: string;
  time_zone: string;
}

export type HaErrorKind = "auth" | "not_found" | "timeout" | "network" | "http" | "parse";

export class HomeAssistantError extends Error {
  constructor(
    message: string,
    readonly kind: HaErrorKind,
    readonly status?: number,
  ) {
    super(message);
    this.name = "HomeAssistantError";
  }
}

export class HomeAssistantClient {
  constructor(
    private readonly cfg: HomeAssistantEnv,
    private readonly timeoutMs: number,
  ) {}

  get baseUrl() {
    return this.cfg.baseUrl;
  }

  private async get<T>(path: string): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${this.cfg.baseUrl}${path}`, {
        method: "GET",
        headers: { Authorization: `Bearer ${this.cfg.token}`, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const e = err as Error & { cause?: { code?: string } };
      if (e.name === "TimeoutError" || e.name === "AbortError") {
        throw new HomeAssistantError(`Timed out after ${this.timeoutMs} ms`, "timeout");
      }
      throw new HomeAssistantError(e.cause?.code ? `Connection failed (${e.cause.code})` : "Connection failed", "network");
    }

    if (res.status === 401 || res.status === 403) {
      throw new HomeAssistantError("Authentication failed — check HOME_ASSISTANT_TOKEN", "auth", res.status);
    }
    if (res.status === 404) throw new HomeAssistantError("Not found", "not_found", 404);
    if (!res.ok) throw new HomeAssistantError(`HTTP ${res.status}`, "http", res.status);

    try {
      return (await res.json()) as T;
    } catch {
      throw new HomeAssistantError("Unexpected response (not JSON) — is HOME_ASSISTANT_URL the HA base URL?", "parse");
    }
  }

  ping() {
    return this.get<{ message: string }>("/api/");
  }

  config() {
    return this.get<HaConfig>("/api/config");
  }

  state(entityId: string) {
    return this.get<HaState>(`/api/states/${encodeURIComponent(entityId)}`);
  }

  /**
   * State history for the given entities. Returns one series per entity that
   * has data; the first entry in each series is the state at `start`.
   */
  history(entityIds: string[], start: Date, end: Date) {
    if (!entityIds.length) return Promise.resolve([] as HaHistoryEntry[][]);
    const params = new URLSearchParams({
      filter_entity_id: entityIds.join(","),
      end_time: end.toISOString(),
      significant_changes_only: "0",
    });
    // Flag parameters without values.
    const flags = "&minimal_response&no_attributes";
    return this.get<HaHistoryEntry[][]>(
      `/api/history/period/${encodeURIComponent(start.toISOString())}?${params.toString()}${flags}`,
    );
  }
}

const clients = new Map<string, HomeAssistantClient>();

export function getHomeAssistantClient(cfg: HomeAssistantEnv, timeoutMs: number): HomeAssistantClient {
  const key = `${cfg.baseUrl}|${cfg.token.slice(-6)}|${timeoutMs}`;
  let c = clients.get(key);
  if (!c) {
    c = new HomeAssistantClient(cfg, timeoutMs);
    clients.set(key, c);
  }
  return c;
}
