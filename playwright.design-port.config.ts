import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.MCH_TEST_PORT ?? 3110);
const CANVAS_PORT = Number(process.env.MCH_CANVAS_PORT ?? 3199);
const HOST = "127.0.0.1";

/** Designer proof captures (welcome, listening, demo); not part of `npm test`. */
export default defineConfig({
  testDir: "./measure",
  testMatch: /design-port-(welcome|listening|demo)\.measure\.ts$/,
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  reporter: [["list"]],
  use: {
    baseURL: `http://${HOST}:${PORT}`,
    trace: "off",
    video: "off",
  },
  webServer: [
    {
      command: `npx next dev --port ${PORT}`,
      env: {
        ...process.env,
        // Issue 173: design-port runs make no paid calls either; empty keys stop every
        // provider route at its missing-key check.
        OPENAI_API_KEY: "",
        NEXUS_API_KEY: "",
        RESEND_API_KEY: "",
        RESEND_CONTACTS_API_KEY: "",
        SESSION_SECRET: process.env.SESSION_SECRET ?? "playwright-test-session-secret",
        // #82: many page loads from one IP; see playwright.config.ts.
        MCH_MINT_LIMIT: process.env.MCH_MINT_LIMIT ?? "100000",
      },
      url: `http://${HOST}:${PORT}/`,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: `python3 -m http.server ${CANVAS_PORT} --bind ${HOST}`,
      cwd: "design/canvas",
      url: `http://${HOST}:${CANVAS_PORT}/Welcome.dc.html`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});