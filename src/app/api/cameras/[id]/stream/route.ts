import { connection, type NextRequest } from "next/server";
import { getProvider } from "@/lib/providers";
import { errorResponse, mediaResponse } from "@/lib/server/http";

/**
 * Proxied MJPEG stream (live mode with Frigate only). The upstream request is
 * tied to this request's abort signal, so closing the viewer ends it.
 */
export async function GET(request: NextRequest, ctx: RouteContext<"/api/cameras/[id]/stream">) {
  await connection();
  try {
    const { id } = await ctx.params;
    const sp = request.nextUrl.searchParams;
    const height = Math.min(Math.max(Number(sp.get("h")) || 720, 144), 1080);
    const fps = Math.min(Math.max(Number(sp.get("fps")) || 5, 1), 15);
    const { provider } = await getProvider();
    const stream = await provider.openCameraStream(id, { height, fps, signal: request.signal });
    return mediaResponse(stream, { "X-Accel-Buffering": "no" });
  } catch (err) {
    return errorResponse(err);
  }
}
