import { defineConfig } from "@playwright/test";

// Port 3000 on this machine belongs to an unrelated long-running service, so
// the app uses 3100. `npm run dev` uses the same port.
const PORT = Number(process.env.MCH_TEST_PORT ?? 3100);
const HOST = "127.0.0.1";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: `http://${HOST}:${PORT}`,
    viewport: { width: 1180, height: 820 },
    trace: "off",
    video: "off",
  },
  webServer: {
<<<<<<< HEAD
    command: "npm run dev",
    env: {
      ...process.env,
      SESSION_SECRET: process.env.SESSION_SECRET ?? "playwright-test-session-secret",
    },
=======
    command: `npx next dev --port ${PORT}`,
>>>>>>> ce6cb9c (feat(listening): wave C screen proof, matrix captures, E2E measure)
    url: `http://${HOST}:${PORT}/mycallhelper`,
    // Never adopt a server we did not start: a foreign service answering on the
    // port would otherwise be treated as "ready".
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
