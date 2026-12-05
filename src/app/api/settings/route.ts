import { connection } from "next/server";
import { readServerEnv } from "@/lib/server/env";
import { errorResponse, isSameOrigin, json } from "@/lib/server/http";
import { loadSettings, resetSettings, saveSettings } from "@/lib/server/settings-store";

/**
 * Non-secret application settings (device names, grouping, entity mappings,
 * preferences). Credentials are environment-only and never appear here.
 */
async function payload() {
  const { settings, loadError, lockedMode } = await loadSettings();
  const env = readServerEnv();
  return {
    settings,
    loadError,
    lockedMode,
    environment: {
      homeAssistantConfigured: Boolean(env.homeAssistant),
      frigateConfigured: Boolean(env.frigate),
      frigateAuth: Boolean(env.frigate?.username && env.frigate?.password),
    },
  };
}

export async function GET() {
  await connection();
  try {
    return json(await payload());
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "Cross-origin request rejected" }, { status: 403 });
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Body must be JSON" }, { status: 400 });
    }
    const result = await saveSettings(body);
    if (!result.ok) return json({ error: "Validation failed", issues: result.issues }, { status: 400 });
    return json(await payload());
  } catch (err) {
    return errorResponse(err);
  }
}

/** Reset to the default configuration. */
export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "Cross-origin request rejected" }, { status: 403 });
  try {
    await resetSettings();
    return json(await payload());
  } catch (err) {
    return errorResponse(err);
  }
}
