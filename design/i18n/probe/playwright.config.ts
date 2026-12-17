import base from "../../../playwright.config";
import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

// The repo's own config (dev server, port, env), pointed at this probe only.
const root = resolve(__dirname, "../../..");
export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: "card-fit.spec.ts",
  // A machine whose Chromium is not the repo Playwright's own can point at it: PW_CHROMIUM=/path/to/chrome
  use: { ...base.use, launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {} },
  webServer: { ...(base.webServer as object), cwd: root } as typeof base.webServer,
});
