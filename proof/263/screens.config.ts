import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// Issue 263: generate the real Listening and STOP captures used on the front page.
export default defineConfig({
  ...base,
  globalTeardown: path.resolve(__dirname, "..", "..", "tests", "paid-call-guard-teardown.ts"),
  testDir: __dirname,
  testMatch: /screens\.spec\.ts$/,
  webServer: { ...(base.webServer as object), cwd: path.resolve(__dirname, "..", "..") } as typeof base.webServer,
});
