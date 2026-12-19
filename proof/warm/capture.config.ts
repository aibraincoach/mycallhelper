import path from "node:path";
import { defineConfig } from "@playwright/test";
import base from "../../playwright.config";

// Warm boards (issue 236) proof captures: 390x844 and 1180x820, 100%/200%, normal/high
// contrast, plus the French and Spanish Welcome hero. Run:
//   CAPTURE_DIR=proof/warm/after npx playwright test -c proof/warm/capture.config.ts
export default defineConfig({
  ...base,
  globalTeardown: path.resolve(__dirname, "..", "..", "tests", "paid-call-guard-teardown.ts"),
  testDir: __dirname,
  testMatch: /capture\.spec\.ts$/,
  webServer: { ...(base.webServer as object), cwd: path.resolve(__dirname, "..", "..") } as typeof base.webServer,
});
