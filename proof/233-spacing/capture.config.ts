import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// Issue 233 (Arshan pass A) proof: before/after captures for the spacing snap
// (390x844 and 320x568 at 200%) and the notes void (calm 390x844 and 360x700 at
// 100% and 200%). Run: CAPTURE_DIR=<dir> npx playwright test -c proof/233-spacing/capture.config.ts
export default defineConfig({
  ...base,
  globalTeardown: path.resolve(__dirname, "..", "..", "tests", "paid-call-guard-teardown.ts"),
  testDir: __dirname,
  testMatch: /capture\.spec\.ts$/,
  webServer: { ...(base.webServer as object), cwd: path.resolve(__dirname, "..", "..") } as typeof base.webServer,
});
