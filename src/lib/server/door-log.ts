import "server-only";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { invalidate } from "./cache";
import { readServerEnv } from "./env";

/**
 * Door changes made from the keyboard (G) while the built-in simulator is the
 * data source. Stored next to the settings file so they survive restarts and
 * are never overwritten by a settings save.
 */

const FILE_NAME = "coopcontrol.door-log.json";
const MAX_ENTRIES = 1000;

const entrySchema = z.object({
  deviceId: z.string(),
  state: z.enum(["open", "closed"]),
  at: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Expected an ISO timestamp"),
});
const fileSchema = z.object({ entries: z.array(entrySchema) });

export type DoorChange = z.infer<typeof entrySchema>;

let memo: DoorChange[] | null = null;

function filePath() {
  return path.join(readServerEnv().dataDir, FILE_NAME);
}

export async function loadDoorLog(): Promise<DoorChange[]> {
  if (memo) return memo;
  try {
    const parsed = fileSchema.safeParse(JSON.parse(await readFile(filePath(), "utf8")));
    memo = parsed.success ? parsed.data.entries : [];
  } catch {
    memo = [];
  }
  return memo;
}

async function write(entries: DoorChange[]) {
  const target = filePath();
  await mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify({ entries }, null, 2) + "\n", "utf8");
  await rename(tmp, target);
  memo = entries;
  invalidate();
}

export async function appendDoorChange(change: DoorChange): Promise<void> {
  const entries = [...(await loadDoorLog()), change].slice(-MAX_ENTRIES);
  await write(entries);
}

export async function clearDoorLog(): Promise<void> {
  await rm(filePath(), { force: true });
  memo = [];
  invalidate();
}
