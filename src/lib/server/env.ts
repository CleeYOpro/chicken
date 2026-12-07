import "server-only";
import path from "node:path";
import type { DataMode } from "@/lib/settings/schema";

/**
 * Integration configuration from environment variables.
 *
 * This module is server-only: tokens and passwords read here are used for
 * outbound requests from route handlers and are never serialised into API
 * responses or client bundles. Do not prefix these variables with NEXT_PUBLIC_.
 */

export interface HomeAssistantEnv {
  baseUrl: string;
  token: string;
}

export interface FrigateEnv {
  baseUrl: string;
  username: string | null;
  password: string | null;
}

export interface ServerEnv {
  homeAssistant: HomeAssistantEnv | null;
  frigate: FrigateEnv | null;
  requestTimeoutMs: number;
  dataDir: string;
  /** When set, the data mode cannot be changed from the UI (e.g. a public demo). */
  lockedMode: DataMode | null;
}

export const HOME_ASSISTANT_ENV_VARS = ["HOME_ASSISTANT_URL", "HOME_ASSISTANT_TOKEN"];
export const FRIGATE_ENV_VARS = ["FRIGATE_URL", "FRIGATE_USERNAME (optional)", "FRIGATE_PASSWORD (optional)"];

function clean(v: string | undefined): string | null {
  const t = v?.trim();
  return t ? t : null;
}

function normaliseBaseUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    // Credentials embedded in the URL are not supported: they would leak into logs/targets.
    u.username = "";
    u.password = "";
    return u.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function readServerEnv(): ServerEnv {
  const haUrl = normaliseBaseUrl(clean(process.env.HOME_ASSISTANT_URL));
  const haToken = clean(process.env.HOME_ASSISTANT_TOKEN);
  const frigateUrl = normaliseBaseUrl(clean(process.env.FRIGATE_URL));
  const lock = clean(process.env.COOPCONTROL_LOCK_MODE);
  const timeout = Number(process.env.INTEGRATION_TIMEOUT_MS);

  return {
    homeAssistant: haUrl && haToken ? { baseUrl: haUrl, token: haToken } : null,
    frigate: frigateUrl
      ? {
          baseUrl: frigateUrl,
          username: clean(process.env.FRIGATE_USERNAME),
          password: clean(process.env.FRIGATE_PASSWORD),
        }
      : null,
    requestTimeoutMs: Number.isFinite(timeout) && timeout >= 1000 ? timeout : 8000,
    // Runtime-chosen directory: tell Turbopack not to trace it into the server bundle.
    dataDir: path.resolve(/*turbopackIgnore: true*/ clean(process.env.COOPCONTROL_DATA_DIR) ?? path.join(process.cwd(), "data")),
    lockedMode: lock === "demo" || lock === "live" ? lock : null,
  };
}

/** host[:port] of a base URL, safe to show in the UI. */
export function displayTarget(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return "invalid URL";
  }
}
