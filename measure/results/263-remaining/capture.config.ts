import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../../playwright.config";

// Issue 263 remaining screens: captures for front page, settings, person, problem, demo,
// sample end and 404 at phone, iPad, laptop and 200% text.
// Run: MCH_TEST_PORT=3126 npx playwright test -c measure/results/263-remaining/capture.config.ts
export default defineConfig({
  ...base,
  globalTeardown: path.resolve(__dirname, "..", "..", "..", "tests", "paid-call-guard-teardown.ts"),
  testDir: __dirname,
  testMatch: /capture\.spec\.ts$/,
  webServer: { ...(base.webServer as object), cwd: path.resolve(__dirname, "..", "..", "..") } as typeof base.webServer,
});
