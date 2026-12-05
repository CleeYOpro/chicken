import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional HTTP Basic authentication for the whole dashboard.
 *
 * The dashboard proxies camera frames and sensor data, so anyone who can
 * reach it can see the coop. Set COOPCONTROL_BASIC_AUTH="user:password" to
 * require a login (in addition to keeping the app on a trusted network or
 * behind a reverse proxy with TLS). Unset = no authentication.
 */
function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function proxy(request: NextRequest) {
  const expected = process.env.COOPCONTROL_BASIC_AUTH?.trim();
  if (!expected || !expected.includes(":")) return NextResponse.next();

  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    try {
      if (safeEqual(atob(header.slice(6).trim()), expected)) return NextResponse.next();
    } catch {
      // malformed base64 falls through to the challenge
    }
  }
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="CoopControl", charset="UTF-8"' },
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
