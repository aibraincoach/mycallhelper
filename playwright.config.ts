import { defineConfig } from "@playwright/test";
import { MCH_TEST_HOST, MCH_TEST_PORT } from "./tests/test-server";

// Per-seat port via MCH_TEST_PORT (see mission NOTES.md); never share 3100 across seats.
const PORT = MCH_TEST_PORT;
const HOST = MCH_TEST_HOST;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://${HOST}:${PORT}`,
    viewport: { width: 1180, height: 820 },
    trace: "off",
    video: "off",
  },
  webServer: {
    command: `npx next dev --port ${PORT}`,
    env: {
      ...process.env,
      MCH_TEST_PORT: String(PORT),
      SESSION_SECRET: process.env.SESSION_SECRET ?? "playwright-test-session-secret",
      HELPER_EMAIL_ENABLED: process.env.HELPER_EMAIL_ENABLED ?? "on",
      RESEND_API_KEY: process.env.RESEND_API_KEY ?? "playwright-test-resend-key",
      // #82: the suite loads hundreds of pages from one IP; the real limit (20 per
      // 10 minutes) is tested directly in tests/41-deploy-gate-limits.spec.ts.
      MCH_MINT_LIMIT: process.env.MCH_MINT_LIMIT ?? "100000",
    },
    url: `http://${HOST}:${PORT}/mycallhelper`,
    // Never adopt a server we did not start: a foreign service answering on the
    // port would otherwise be treated as "ready".
    reuseExistingServer: false,
    timeout: 180_000,
  },
});