import { defineConfig } from "@playwright/test";

// Measurement runs (slices 04 and 05): real API calls, real cost. Kept out of
// `npm test` and CI — run explicitly, with keys in the environment:
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:check
//
// The Playwright runner is used only for TypeScript, the "@/" alias and a
// long timeout; no browser and no web server are started.
//
// Slice 04's transcription measurement needs a real browser and the dev
// server, so it has its own config (playwright.transcription.config.ts) and
// is excluded here.
export default defineConfig({
  testDir: "./measure",
  testMatch: /\.measure\.ts$/,
  testIgnore: /(transcription|runon|listening|split|sweep)\.measure\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 60 * 60 * 1000,
  reporter: [["list"]],
});
