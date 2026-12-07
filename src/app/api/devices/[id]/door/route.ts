import { getProvider } from "@/lib/providers";
import { appendDoorChange } from "@/lib/server/door-log";
import { errorResponse, isSameOrigin, json } from "@/lib/server/http";

// Serialises toggles so two quick presses can't both read "closed" and both open.
let queue: Promise<unknown> = Promise.resolve();

/**
 * POST /api/devices/:id/door — toggle a door contact in the built-in
 * simulator, stamped with the server's clock. Hardware integrations stay
 * read-only: with Home Assistant as the data source the real sensor decides.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/devices/[id]/door">) {
  if (!isSameOrigin(request)) return json({ error: "Cross-origin request rejected" }, { status: 403 });
  const { id } = await ctx.params;

  const run = async () => {
    const { provider } = await getProvider();
    if (provider.mode !== "demo") {
      return json({ error: "The door follows the real sensor while Home Assistant is the data source" }, { status: 409 });
    }
    const snapshot = await provider.getSnapshot();
    const status = snapshot.devices.find((d) => d.device.id === id);
    if (!status) return json({ error: `Unknown device "${id}"` }, { status: 404 });
    if (!status.contact) return json({ error: `${status.device.name} is not a door sensor` }, { status: 400 });
    if (status.connectivity === "offline") return json({ error: `${status.device.name} is offline` }, { status: 409 });

    const state = status.contact.state === "open" ? "closed" : "open";
    const at = new Date().toISOString();
    await appendDoorChange({ deviceId: id, state, at });
    return json({ deviceId: id, state, at });
  };

  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  try {
    return await result;
  } catch (err) {
    return errorResponse(err);
  }
}
