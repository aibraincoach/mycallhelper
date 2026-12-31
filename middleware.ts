import { NextResponse, type NextRequest } from "next/server";
import { alarmPreviewOrigin } from "./lib/server/scam-check/alarm-access";

/**
 * The app used to live under the /mycallhelper base path. Old links, bookmarks
 * and shared URLs still carry that prefix, so each one permanently redirects to
 * the same path at the site root (/mycallhelper/welcome -> /welcome,
 * /mycallhelper/ -> /).
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/ops/alarms" && request.nextUrl.searchParams.get("probe") === "1" && alarmPreviewOrigin()) {
    return new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  }
  if (pathname !== "/mycallhelper" && !pathname.startsWith("/mycallhelper/")) {
    return NextResponse.next();
  }
  const stripped = pathname.slice("/mycallhelper".length) || "/";
  const url = request.nextUrl.clone();
  url.pathname = stripped;
  return NextResponse.redirect(url, 308);
}

export const config = {
  matcher: ["/mycallhelper", "/mycallhelper/:path*", "/ops/alarms"],
};
