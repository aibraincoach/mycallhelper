import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: "/mycallhelper",
  // There is a stray lockfile in the home directory; pin the tracing root to
  // this project so the build does not guess.
  outputFileTracingRoot: process.cwd(),
  // No dev-mode badge: the app's own screens are what the evidence shows.
  devIndicators: false,
  // Playwright loads the dev server from 127.0.0.1. Without this, Next logs a
  // cross-origin warning that the dev overlay shows as an "Issue" badge over
  // the bottom of every proof capture. Dev-only; no effect on the build.
  allowedDevOrigins: ["127.0.0.1"],
};

export default nextConfig;
