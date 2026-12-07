import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createDefaultSettings } from "@/lib/settings/defaults";
import { settingsSchema, type CoopSettings } from "@/lib/settings/schema";
import { serverTimeZone } from "@/lib/domain/time";
import { invalidate } from "./cache";
import { clearDoorLog } from "./door-log";
import { readServerEnv } from "./env";

/**
 * Settings persistence: a single JSON file (data/coopcontrol.settings.json by
 * default, see COOPCONTROL_DATA_DIR). It holds device names, grouping,
 * integration *mappings* and preferences — never credentials.
 */

const FILE_NAME = "coopcontrol.settings.json";

export interface LoadedSettings {
  settings: CoopSettings;
  /** Set when the file existed but could not be used (defaults were returned instead). */
  loadError: string | null;
  lockedMode: CoopSettings["mode"] | null;
}

let memo: { at: number; value: LoadedSettings } | null = null;
const MEMO_MS = 1000;

function filePath() {
  return path.join(readServerEnv().dataDir, FILE_NAME);
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Fill fields missing from an older settings file with current defaults. Arrays are taken as-is. */
function mergeDefaults(defaults: unknown, value: unknown): unknown {
  if (!isPlainObject(defaults) || !isPlainObject(value)) return value === undefined ? defaults : value;
  const out: Record<string, unknown> = { ...defaults };
  for (const [k, v] of Object.entries(value)) out[k] = mergeDefaults(defaults[k], v);
  return out;
}

function applyLock(settings: CoopSettings, lockedMode: CoopSettings["mode"] | null): CoopSettings {
  return lockedMode ? { ...settings, mode: lockedMode } : settings;
}

export async function loadSettings(): Promise<LoadedSettings> {
  if (memo && Date.now() - memo.at < MEMO_MS) return memo.value;

  const { lockedMode } = readServerEnv();
  const defaults = createDefaultSettings(serverTimeZone());
  let value: LoadedSettings;

  try {
    const raw = await readFile(filePath(), "utf8");
    const parsed = settingsSchema.safeParse(mergeDefaults(defaults, JSON.parse(raw)));
    value = parsed.success
      ? { settings: applyLock(parsed.data, lockedMode), loadError: null, lockedMode }
      : {
          settings: applyLock(defaults, lockedMode),
          loadError: `Settings file is invalid (${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}); using defaults`,
          lockedMode,
        };
  } catch (err) {
    const missing = (err as NodeJS.ErrnoException)?.code === "ENOENT";
    value = {
      settings: applyLock(defaults, lockedMode),
      loadError: missing ? null : `Could not read settings file: ${(err as Error).message}`,
      lockedMode,
    };
  }

  memo = { at: Date.now(), value };
  return value;
}

export type SaveResult =
  | { ok: true; settings: CoopSettings }
  | { ok: false; issues: { path: string; message: string }[] };

export async function saveSettings(input: unknown): Promise<SaveResult> {
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }

  const { lockedMode } = readServerEnv();
  const toWrite = applyLock(parsed.data, lockedMode);
  const target = filePath();
  await mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(toWrite, null, 2) + "\n", "utf8");
  await rename(tmp, target);

  memo = null;
  invalidate();
  return { ok: true, settings: toWrite };
}

export async function resetSettings(): Promise<CoopSettings> {
  const result = await saveSettings(createDefaultSettings(serverTimeZone()));
  if (!result.ok) throw new Error("Default settings failed validation");
  await clearDoorLog();
  return result.settings;
}
