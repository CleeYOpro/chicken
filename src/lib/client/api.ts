/**
 * Browser-side API wrapper. The browser only ever talks to this app's own
 * /api routes; integration hosts and credentials are never exposed to it.
 */
import type { EventsResponse, EventType, IntegrationStatus, SystemSnapshot } from "@/lib/domain/types";
import type { CoopSettings } from "@/lib/settings/schema";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly issues?: { path: string; message: string }[],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { cache: "no-store", ...init });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError("CoopControl server unreachable", 0);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(body?.error ?? `Request failed (${res.status})`, res.status, body?.issues);
  }
  return body as T;
}

export type SystemResponse = SystemSnapshot & { settingsWarning: string | null };

export interface SettingsResponse {
  settings: CoopSettings;
  loadError: string | null;
  lockedMode: CoopSettings["mode"] | null;
  environment: { homeAssistantConfigured: boolean; frigateConfigured: boolean; frigateAuth: boolean };
}

export interface EventsParams {
  from: Date;
  to: Date;
  devices?: string[];
  types?: EventType[];
  limit?: number;
  bucket?: "hour" | "day";
}

export function eventsUrl(p: EventsParams): string {
  const q = new URLSearchParams({ from: p.from.toISOString(), to: p.to.toISOString() });
  if (p.devices?.length) q.set("device", p.devices.join(","));
  if (p.types?.length) q.set("type", p.types.join(","));
  if (p.limit) q.set("limit", String(p.limit));
  if (p.bucket) q.set("bucket", p.bucket);
  return `/api/events?${q.toString()}`;
}

export const api = {
  system: (signal?: AbortSignal) => request<SystemResponse>("/api/system", { signal }),
  events: (p: EventsParams, signal?: AbortSignal) => request<EventsResponse>(eventsUrl(p), { signal }),
  settings: (signal?: AbortSignal) => request<SettingsResponse>("/api/settings", { signal }),
  saveSettings: (settings: CoopSettings) =>
    request<SettingsResponse>("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    }),
  resetSettings: () => request<SettingsResponse>("/api/settings", { method: "DELETE" }),
  toggleDoor: (deviceId: string) =>
    request<{ deviceId: string; state: "open" | "closed"; at: string }>(`/api/devices/${encodeURIComponent(deviceId)}/door`, { method: "POST" }),
  integrations: (probe: boolean) =>
    request<{ integrations: IntegrationStatus[] }>(`/api/integrations${probe ? "?probe=1" : ""}`),
};

export function frameUrl(deviceId: string, height: number, nonce: number | string): string {
  return `/api/cameras/${encodeURIComponent(deviceId)}/frame?h=${height}&t=${nonce}`;
}

export function streamUrl(deviceId: string, height = 720, fps = 5): string {
  return `/api/cameras/${encodeURIComponent(deviceId)}/stream?h=${height}&fps=${fps}`;
}

export function thumbnailUrl(eventId: string): string {
  return `/api/events/${encodeURIComponent(eventId)}/thumbnail`;
}
