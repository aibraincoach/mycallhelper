import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// Slice 49 phase (a) proof: the screen matrix, captured before and after the
// dictionary move. Run: CAPTURE_DIR=<dir> npx playwright test -c proof/i18n-a/capture.config.ts
export default defineConfig({
  ...base,
  // The base config's global teardown is relative to the repo root, not this folder.
  globalTeardown: path.resolve(__dirname, "..", "..", "tests", "paid-call-guard-teardown.ts"),
  testDir: __dirname,
  testMatch: /capture\.spec\.ts$/,
  webServer: { ...(base.webServer as object), cwd: path.resolve(__dirname, "..", "..") } as typeof base.webServer,
});
