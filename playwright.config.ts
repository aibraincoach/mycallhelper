import { defineConfig } from "@playwright/test";
import { MCH_TEST_HOST, MCH_TEST_PORT } from "./tests/test-server";

// Per-seat port via MCH_TEST_PORT (see mission NOTES.md); never share 3100 across seats.
const PORT = MCH_TEST_PORT;
const HOST = MCH_TEST_HOST;

// Issue 173: one id per run, shared with the test server and the workers (they inherit
// process.env), so the paid-call guard's files belong to this run alone.
process.env.MCH_TEST_RUN_ID ??= `${Date.now()}-${process.pid}-${PORT}`;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  // Issue 173: fails the run if the test server tried to reach a paid provider.
  globalTeardown: "./tests/paid-call-guard-teardown.ts",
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
      // Issue 173: no live keys, ever. Playwright 1.66 merges this object over
      // process.env (it cannot unset a variable), so each key is set to "" here.
      // Next's env loader only fills variables that are undefined, so an empty
      // string also stops a .env*.local file in the checkout from supplying a key.
      OPENAI_API_KEY: "",
      NEXUS_API_KEY: "",
      RESEND_API_KEY: "",
      RESEND_CONTACTS_API_KEY: "",
      // Turns on the paid-call fetch guard (instrumentation.ts, lib/server/test-fetch-guard.ts).
      // MCH_TEST_RUN_ID (set above) reaches the server through process.env.
      MCH_TEST: "1",
      // #82: the suite loads hundreds of pages from one IP; the real limit (60 per
      // 10 minutes) is tested directly in tests/41-deploy-gate-limits.spec.ts.
      MCH_MINT_LIMIT: process.env.MCH_MINT_LIMIT ?? "100000",
    },
    url: `http://${HOST}:${PORT}/`,
    // Never adopt a server we did not start: a foreign service answering on the
    // port would otherwise be treated as "ready".
    reuseExistingServer: false,
    timeout: 180_000,
  },
});