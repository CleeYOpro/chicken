import { connection, type NextRequest } from "next/server";
import { getProvider } from "@/lib/providers";
import { bucketEvents, countByType, isEventType, pickBucketSize, sortNewestFirst } from "@/lib/domain/events";
import { DAY } from "@/lib/domain/time";
import type { EventsResponse } from "@/lib/domain/types";
import { errorResponse, json, parseTime } from "@/lib/server/http";
import { loadSettings } from "@/lib/server/settings-store";

const MAX_RANGE = 90 * DAY;
const DEFAULT_LIMIT = 500;
const MAX_LIMIT = 5000;

/**
 * GET /api/events?from=&to=&device=a,b&type=motion,door_opened&limit=&bucket=hour|day
 * Filtered events (newest first, capped by limit) plus zero-filled frequency
 * buckets and per-type counts computed over the full filtered set.
 */
export async function GET(request: NextRequest) {
  await connection();
  try {
    const sp = request.nextUrl.searchParams;
    const now = Date.now();
    // Nothing can have happened after "now"; clamping keeps future buckets out of charts.
    const to = new Date(Math.min(parseTime(sp.get("to"), now).getTime(), now));
    let from = parseTime(sp.get("from"), to.getTime() - DAY);
    if (from >= to) return json({ error: "`from` must be before `to`" }, { status: 400 });
    if (to.getTime() - from.getTime() > MAX_RANGE) from = new Date(to.getTime() - MAX_RANGE);

    const deviceIds = sp.get("device")?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
    const rawTypes = sp.get("type")?.split(",").map((s) => s.trim()).filter(Boolean) ?? [];
    const unknownTypes = rawTypes.filter((t) => !isEventType(t));
    if (unknownTypes.length) return json({ error: `Unknown event type(s): ${unknownTypes.join(", ")}` }, { status: 400 });
    const types = rawTypes.filter(isEventType);
    const limit = Math.min(Math.max(Number(sp.get("limit")) || DEFAULT_LIMIT, 1), MAX_LIMIT);
    const bucketParam = sp.get("bucket");
    const bucketSize = bucketParam === "hour" || bucketParam === "day" ? bucketParam : pickBucketSize(from, to);
    if (bucketSize === "hour" && to.getTime() - from.getTime() > 14 * DAY) {
      return json({ error: "Hourly buckets are limited to 14 days" }, { status: 400 });
    }

    const [{ provider }, { settings }] = await Promise.all([getProvider(), loadSettings()]);
    const { events, warnings } = await provider.getEvents({ from, to, deviceIds, types });
    const sorted = sortNewestFirst(events);
    const tz = settings.site.timeZone;

    const body: EventsResponse = {
      mode: provider.mode,
      simulated: provider.mode === "demo",
      generatedAt: new Date(now).toISOString(),
      timeZone: tz,
      range: { from: from.toISOString(), to: to.toISOString() },
      bucketSize,
      buckets: bucketEvents(sorted, from, to, bucketSize, tz),
      counts: countByType(sorted),
      total: sorted.length,
      events: sorted.slice(0, limit),
      truncated: sorted.length > limit,
      warnings,
    };
    return json(body);
  } catch (err) {
    return errorResponse(err);
  }
}
