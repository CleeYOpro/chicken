import "server-only";
import { ProviderError } from "@/lib/providers/types";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, { ...init, headers: { ...NO_STORE, ...(init.headers ?? {}) } });
}

export function errorResponse(err: unknown): Response {
  if (err instanceof ProviderError) {
    return json({ error: err.message, ...(err.detail ?? {}) }, { status: err.status });
  }
  console.error("[coopcontrol] unhandled API error", err);
  return json({ error: "Internal error" }, { status: 500 });
}

/**
 * Reject cross-site requests to state-changing endpoints. Browsers always send
 * Origin on POST/PUT/DELETE; it must match the host the app is served from.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Accepts ISO strings or epoch milliseconds. */
export function parseTime(value: string | null, fallback: number): Date {
  if (!value) return new Date(fallback);
  const n = Number(value);
  const t = Number.isFinite(n) && value.trim() !== "" && /^\d+$/.test(value) ? n : Date.parse(value);
  return Number.isNaN(t) ? new Date(fallback) : new Date(t);
}

export function mediaResponse(
  result: { body: BodyInit; contentType: string; capturedAt: string | null; simulated: boolean },
  extra: Record<string, string> = {},
): Response {
  const headers: Record<string, string> = {
    ...NO_STORE,
    "Content-Type": result.contentType,
    "X-Content-Type-Options": "nosniff",
    "X-Data-Simulated": result.simulated ? "1" : "0",
    ...extra,
  };
  if (result.capturedAt) headers["X-Captured-At"] = result.capturedAt;
  // SVG placeholders must never execute script if opened directly.
  if (result.contentType.startsWith("image/svg")) headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'";
  return new Response(result.body, { headers });
}
