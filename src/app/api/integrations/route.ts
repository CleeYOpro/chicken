import { connection, type NextRequest } from "next/server";
import { getProvider } from "@/lib/providers";
import { errorResponse, json } from "@/lib/server/http";

/** Integration status. ?probe=1 actively tests each configured integration (read-only requests). */
export async function GET(request: NextRequest) {
  await connection();
  try {
    const probe = request.nextUrl.searchParams.get("probe") === "1";
    const { provider } = await getProvider();
    return json({ integrations: await provider.getIntegrationStatus({ probe }) });
  } catch (err) {
    return errorResponse(err);
  }
}
