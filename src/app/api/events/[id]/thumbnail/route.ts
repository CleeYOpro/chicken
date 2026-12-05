import { connection, type NextRequest } from "next/server";
import { getProvider } from "@/lib/providers";
import { errorResponse, mediaResponse } from "@/lib/server/http";

/** Detection thumbnail (Frigate in live mode, a labelled placeholder in demo mode). */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/events/[id]/thumbnail">) {
  await connection();
  try {
    const { id } = await ctx.params;
    const { provider } = await getProvider();
    return mediaResponse(await provider.getEventThumbnail(decodeURIComponent(id)));
  } catch (err) {
    return errorResponse(err);
  }
}
