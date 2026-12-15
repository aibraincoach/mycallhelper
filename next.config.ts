import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  basePath: "/mycallhelper",
  // There is a stray lockfile in the home directory; pin the tracing root to
  // this project so the build does not guess.
  outputFileTracingRoot: process.cwd(),
  // No dev-mode badge: the app's own screens are what the evidence shows.
  devIndicators: false,
};

export default nextConfig;
