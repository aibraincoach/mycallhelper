import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// Issue 263 proof: front-page onboarding captures at phone, iPad and laptop.
// Run: CAPTURE_DIR=proof/263/after npx playwright test -c proof/263/capture.config.ts
export default defineConfig({
  ...base,
  globalTeardown: path.resolve(__dirname, "..", "..", "tests", "paid-call-guard-teardown.ts"),
  testDir: __dirname,
  testMatch: /capture\.spec\.ts$/,
  webServer: { ...(base.webServer as object), cwd: path.resolve(__dirname, "..", "..") } as typeof base.webServer,
});
