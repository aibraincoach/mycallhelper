import { defineConfig } from "@playwright/test";

// Slice 04 (#3): the transcription-delay measurement. Real API calls, real
// cost; kept out of `npm test` and CI — run explicitly:
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:transcription
//
// Unlike the other measure runs, this one needs a real browser (WebRTC, Web
// Audio) and the dev server for the dev-only harness page. Autoplay is allowed
// so Web Audio can start without a user gesture.
const PORT = Number(process.env.MCH_TEST_PORT ?? 3100);
const HOST = "127.0.0.1";

export default defineConfig({
  testDir: "./measure",
  testMatch: /(transcription|runon|listening|listening-07c-check|split|sweep)\.measure\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 60 * 60 * 1000,
  reporter: [["list"]],
  use: {
    baseURL: `http://${HOST}:${PORT}`,
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  webServer: {
    command: `npx next dev --port ${PORT}`,
    url: `http://${HOST}:${PORT}/mycallhelper`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
