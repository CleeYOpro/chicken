import { connection } from "next/server";
import { getProvider } from "@/lib/providers";
import { errorResponse, json } from "@/lib/server/http";

/** Current device states, system health, integration status and the last 24 h of events. */
export async function GET() {
  await connection();
  try {
    const { provider, loadError } = await getProvider();
    const snapshot = await provider.getSnapshot();
    return json({ ...snapshot, settingsWarning: loadError });
  } catch (err) {
    return errorResponse(err);
  }
}
