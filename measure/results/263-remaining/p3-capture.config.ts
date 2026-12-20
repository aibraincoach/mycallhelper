import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../../playwright.config";

// Issue 263 remaining screens (PR: problem/error, 404, demo start, sample end) captures.
export default defineConfig({
  ...base,
  globalTeardown: path.resolve(__dirname, "..", "..", "..", "tests", "paid-call-guard-teardown.ts"),
  testDir: __dirname,
  testMatch: /p3-capture\.spec\.ts$/,
  webServer: { ...(base.webServer as object), cwd: path.resolve(__dirname, "..", "..", "..") } as typeof base.webServer,
});
