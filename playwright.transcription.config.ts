import { defineConfig } from "@playwright/test";
import { MCH_TEST_HOST, MCH_TEST_PORT } from "./tests/test-server";

// Slice 04 (#3): the transcription-delay measurement. Real API calls, real
// cost; kept out of `npm test` and CI — run explicitly:
//
//   set -a; . ~/.config/mycallhelper/env; set +a; npm run measure:transcription
//
// Unlike the other measure runs, this one needs a real browser (WebRTC, Web
// Audio) and the dev server for the dev-only harness page. Autoplay is allowed
// so Web Audio can start without a user gesture.
const PORT = MCH_TEST_PORT;
const HOST = MCH_TEST_HOST;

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
    env: {
      ...process.env,
      MCH_TEST_PORT: String(PORT),
    },
    url: `http://${HOST}:${PORT}/mycallhelper`,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
