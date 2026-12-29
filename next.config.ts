import type { NextConfig } from "next";
import { langPreviewFlag } from "./lib/i18n/preview";
import { securityHeaders } from "./lib/security-headers";
import { assertProductionPrivacyReady } from "./lib/privacy/legal-basis";

assertProductionPrivacyReady(process.env.VERCEL_ENV);

const nextConfig: NextConfig = {
  // Issues 330 and 335: security headers on every response, pages, assets and API alike.
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders(process.env.NODE_ENV === "production") },
      // The versioned worklet can be cached: a new build ships a new file name.
      { source: "/early-audio-worklet.v2.js", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
  // Legacy /mycallhelper/... redirects are handled in middleware (including
  // /mycallhelper/ -> /), so Next must not strip the trailing slash first.
  skipTrailingSlashRedirect: true,
  // There is a stray lockfile in the home directory; pin the tracing root to
  // this project so the build does not guess.
  outputFileTracingRoot: process.cwd(),
  // Issue 331: the scam-check prompts are read from disk at run time
  // (lib/server/scam-check/service.ts), never imported. Pin them into the two
  // functions that read them, so shipping them does not depend on what the
  // build tracer happens to follow. Keys are matched against the route with
  // picomatch "contains"; after a Next upgrade, repeat the docs/style.md proof.
  outputFileTracingIncludes: {
    "/api/check": ["./lib/server/scam-check/prompts/*.md"],
    "/api/summary": ["./lib/server/scam-check/prompts/*.md"],
  },
  // No dev-mode badge: the app's own screens are what the evidence shows.
  devIndicators: false,
  // Playwright loads the dev server from 127.0.0.1. Without this, Next logs a
  // cross-origin warning that the dev overlay shows as an "Issue" badge over
  // the bottom of every proof capture. Dev-only; no effect on the build.
  allowedDevOrigins: ["127.0.0.1"],
  // Slice 49 (issue 14): ?lang= review previews are off in production (lib/i18n/preview.ts).
  env: { MCH_LANG_PREVIEW: langPreviewFlag(process.env.VERCEL_ENV) },
};

export default nextConfig;
