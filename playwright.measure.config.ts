import { defineConfig } from "@playwright/test";

// Measurement runs (slices 04 and 05): real API calls, real cost. Kept out of
// `npm test` and CI — run explicitly, with keys in the environment:
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:transcription
//
// Slice 04 needs a real browser (WebRTC, Web Audio) and the dev server for the
// dev-only harness page. Autoplay is allowed so Web Audio can start without a
// user gesture.
const PORT = 3100;
const HOST = "127.0.0.1";

export default defineConfig({
  testDir: "./measure",
  testMatch: /\.measure\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 60 * 60 * 1000,
  reporter: [["list"]],
  use: {
    baseURL: `http://${HOST}:${PORT}`,
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  webServer: {
    command: "npm run dev",
    url: `http://${HOST}:${PORT}/mycallhelper`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
