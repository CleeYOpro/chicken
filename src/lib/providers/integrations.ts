import "server-only";
import type { CoopSettings } from "@/lib/settings/schema";
import type { IntegrationId, IntegrationStatus } from "@/lib/domain/types";
import { FRIGATE_ENV_VARS, HOME_ASSISTANT_ENV_VARS, displayTarget, type ServerEnv } from "@/lib/server/env";
import { getHomeAssistantClient } from "./home-assistant/client";
import { getFrigateClient } from "./frigate/client";

/**
 * Tracks the outcome of the most recent request to each integration so the
 * UI can show connection state without re-probing on every refresh.
 */

interface Result {
  reachable: boolean;
  checkedAt: string;
  latencyMs?: number;
  version?: string;
  error?: string;
}

const lastResults = new Map<IntegrationId, Result>();

export function recordResult(id: IntegrationId, result: Omit<Result, "checkedAt">) {
  const prev = lastResults.get(id);
  lastResults.set(id, {
    ...result,
    version: result.version ?? prev?.version,
    checkedAt: new Date().toISOString(),
  });
}

/** Run `fn`, recording success/failure and latency for the integration. */
export async function track<T>(id: IntegrationId, fn: () => Promise<T>): Promise<T> {
  const started = performance.now();
  try {
    const v = await fn();
    recordResult(id, { reachable: true, latencyMs: Math.round(performance.now() - started) });
    return v;
  } catch (err) {
    recordResult(id, { reachable: false, error: (err as Error).message, latencyMs: Math.round(performance.now() - started) });
    throw err;
  }
}

export function integrationStatuses(env: ServerEnv, settings: CoopSettings): IntegrationStatus[] {
  const ha = lastResults.get("home_assistant");
  const fr = lastResults.get("frigate");
  const out: IntegrationStatus[] = [];

  if (settings.mode === "demo") {
    out.push({
      id: "demo",
      label: "Demo simulator",
      configured: true,
      enabled: true,
      reachable: true,
      checkedAt: new Date().toISOString(),
      envVars: [],
    });
  }
  out.push({
    id: "home_assistant",
    label: "Home Assistant",
    configured: Boolean(env.homeAssistant),
    enabled: settings.integrations.homeAssistant.enabled,
    reachable: env.homeAssistant ? (ha?.reachable ?? null) : null,
    checkedAt: ha?.checkedAt ?? null,
    latencyMs: ha?.latencyMs,
    version: ha?.version,
    error: ha?.reachable === false ? ha.error : undefined,
    target: env.homeAssistant ? displayTarget(env.homeAssistant.baseUrl) : undefined,
    envVars: HOME_ASSISTANT_ENV_VARS,
  });
  out.push({
    id: "frigate",
    label: "Frigate NVR",
    configured: Boolean(env.frigate),
    enabled: settings.integrations.frigate.enabled,
    reachable: env.frigate ? (fr?.reachable ?? null) : null,
    checkedAt: fr?.checkedAt ?? null,
    latencyMs: fr?.latencyMs,
    version: fr?.version,
    error: fr?.reachable === false ? fr.error : undefined,
    target: env.frigate ? displayTarget(env.frigate.baseUrl) : undefined,
    envVars: FRIGATE_ENV_VARS,
  });
  return out;
}

/** Actively test every configured integration (works in demo mode too, before switching to live). */
export async function probeIntegrations(env: ServerEnv, settings: CoopSettings): Promise<IntegrationStatus[]> {
  const jobs: Promise<unknown>[] = [];
  if (env.homeAssistant) {
    const client = getHomeAssistantClient(env.homeAssistant, env.requestTimeoutMs);
    jobs.push(
      track("home_assistant", () => client.config())
        .then((cfg) => recordResult("home_assistant", { reachable: true, version: cfg.version, latencyMs: lastResults.get("home_assistant")?.latencyMs }))
        .catch(() => {}),
    );
  }
  if (env.frigate) {
    const client = getFrigateClient(env.frigate, env.requestTimeoutMs);
    jobs.push(
      track("frigate", () => client.version())
        .then((v) => recordResult("frigate", { reachable: true, version: v, latencyMs: lastResults.get("frigate")?.latencyMs }))
        .catch(() => {}),
    );
  }
  await Promise.all(jobs);
  return integrationStatuses(env, settings);
}
