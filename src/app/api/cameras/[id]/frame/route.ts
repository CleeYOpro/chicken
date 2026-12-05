import { connection, type NextRequest } from "next/server";
import { getProvider } from "@/lib/providers";
import { errorResponse, mediaResponse } from "@/lib/server/http";

/**
 * Latest still frame for a camera. The browser never talks to Frigate
 * directly, so camera credentials and addresses stay server-side.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/cameras/[id]/frame">) {
  await connection();
  try {
    const { id } = await ctx.params;
    const h = Number(request.nextUrl.searchParams.get("h"));
    const { provider } = await getProvider();
    const frame = await provider.getCameraFrame(id, { height: Number.isFinite(h) && h > 0 ? Math.min(h, 1080) : undefined });
    return mediaResponse(frame);
  } catch (err) {
    return errorResponse(err);
  }
}
