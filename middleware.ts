import { NextResponse, type NextRequest } from "next/server";

/**
 * The app used to live under the /mycallhelper base path. Old links, bookmarks
 * and shared URLs still carry that prefix, so each one permanently redirects to
 * the same path at the site root (/mycallhelper/welcome -> /welcome,
 * /mycallhelper/ -> /).
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname !== "/mycallhelper" && !pathname.startsWith("/mycallhelper/")) {
    return NextResponse.next();
  }
  const stripped = pathname.slice("/mycallhelper".length) || "/";
  const url = request.nextUrl.clone();
  url.pathname = stripped;
  return NextResponse.redirect(url, 308);
}

export const config = {
  matcher: ["/mycallhelper", "/mycallhelper/:path*"],
};
