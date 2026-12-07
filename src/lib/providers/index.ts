import "server-only";
import { readServerEnv } from "@/lib/server/env";
import { loadSettings } from "@/lib/server/settings-store";
import { loadDoorLog } from "@/lib/server/door-log";
import { DemoProvider } from "./demo/demo-provider";
import { LiveProvider } from "./live/live-provider";
import type { CoopProvider } from "./types";

export { ProviderError } from "./types";
export type { CoopProvider, MediaResult } from "./types";

/**
 * Resolve the provider for the current request from persisted settings.
 * Adding a new backend means implementing CoopProvider and selecting it here.
 */
export async function getProvider(): Promise<{ provider: CoopProvider; loadError: string | null }> {
  const { settings, loadError } = await loadSettings();
  const env = readServerEnv();
  const provider =
    settings.mode === "live" ? new LiveProvider(settings, env) : new DemoProvider(settings, env, await loadDoorLog());
  return { provider, loadError };
}
