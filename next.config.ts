import type { NextConfig } from "next";
import { langPreviewFlag } from "./lib/i18n/preview";

const nextConfig: NextConfig = {
  basePath: "/mycallhelper",
  // The bare domain (mycallhelper.vercel.app/) used to be an empty 404 because the app
  // lives under the base path. Judges and customers paste the bare domain: send them in.
  async redirects() {
    return [{ source: "/", destination: "/mycallhelper", permanent: false, basePath: false }];
  },
  // There is a stray lockfile in the home directory; pin the tracing root to
  // this project so the build does not guess.
  outputFileTracingRoot: process.cwd(),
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
