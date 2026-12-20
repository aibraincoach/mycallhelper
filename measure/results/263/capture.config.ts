import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../../playwright.config";

export default defineConfig({
  ...base,
  globalTeardown: path.resolve(__dirname, "..", "..", "..", "tests", "paid-call-guard-teardown.ts"),
  testDir: __dirname,
  testMatch: /capture\.spec\.ts$/,
  webServer: { ...(base.webServer as object), cwd: path.resolve(__dirname, "..", "..", "..") } as typeof base.webServer,
});
