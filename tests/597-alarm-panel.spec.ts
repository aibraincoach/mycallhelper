import { expect, test } from "./fixtures";
import { APP, seedSettings } from "./helpers";
import { alarmAccessAllowed, localAlarmFixtureAllowed } from "../lib/server/scam-check/alarm-access";
import fs from "node:fs";

test("597 protection requires exactly the anonymous canonical Vercel redirect", async () => {
  const env = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "ops-alarms", VERCEL_BRANCH_URL: "test-ops.vercel.app", ALARM_OWNER_ONLY_CONFIRMED: "1" };
  const target = "https://test-ops.vercel.app/ops/alarms?probe=1";
  let calls = 0;
  const probe: typeof fetch = async (input, init) => {
    calls++;
    expect(input).toBe(target);
    expect(init).toMatchObject({ method: "GET", redirect: "manual", cache: "no-store", credentials: "omit" });
    expect(init?.headers).toBeUndefined();
    return new Response(null, { status: 302, headers: { location: "https://vercel.com/sso-api?url=" + encodeURIComponent(target) } });
  };
  expect(await alarmAccessAllowed(env, probe)).toBe(true);
  for (const patch of [{ VERCEL_ENV: "production" }, { VERCEL_GIT_COMMIT_REF: "wrong" }, { VERCEL_BRANCH_URL: "example.org" }]) {
    expect(await alarmAccessAllowed({ ...env, ...patch }, probe)).toBe(false);
  }
  expect(calls).toBe(1);
  for (const response of [new Response(null, { status: 204 }), new Response(null, { status: 302, headers: { location: "https://example.org/sso-api?url=" + encodeURIComponent(target) } })]) {
    expect(await alarmAccessAllowed(env, async () => response)).toBe(false);
  }
  expect(await alarmAccessAllowed(env, async () => { throw new Error("network"); })).toBe(false);
  expect(localAlarmFixtureAllowed({ NODE_ENV: "production", MCH_TEST: "1" })).toBe(false);
  expect(localAlarmFixtureAllowed({ NODE_ENV: "development", MCH_TEST: "1", VERCEL_ENV: "preview" })).toBe(false);
});

test.describe("597 denied route", () => {
  test.use({ allowedConsoleErrors: [/404.*Not Found|status of 404/] });
  test("597 direct private page without local fixture is not found", async ({ page }) => {
  const response = await page.goto(APP + "ops/alarms");
  expect(response?.status()).toBe(404);
  await expect(page.locator("[data-alarm-panel]")).toHaveCount(0);
  });
});

for (const width of [320, 390, 1366]) for (const textStep of [0, 4]) for (const contrast of ["normal", "high"] as const) {
  test(`597 panel ${width} ${textStep} ${contrast}`, async ({ page }) => {
    const height = width === 320 ? 568 : width === 390 ? 844 : 768;
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep, contrast });
    await page.goto(APP + "ops/alarms?fixture=full");
    await expect(page.getByRole("heading", { name: "Alarms", exact: true })).toBeVisible();
    await expect(page.locator("[data-state=works]").first()).toBeVisible();
    await expect(page.locator("[data-state=backup]").first()).toBeVisible();
    await expect(page.locator("[data-state=unknown]").first()).toBeVisible();
    await expect(page.getByText(/999 alarms or more/).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Help", exact: true })).not.toBeVisible();
    await expect(page.getByTestId("privacy-footer")).not.toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    const refresh = await page.getByRole("button", { name: "Refresh", exact: true }).boundingBox();
    expect(refresh?.height).toBeGreaterThanOrEqual(48);
    const folder = "/tmp/mch-597-pictures";
    fs.mkdirSync(folder, { recursive: true });
    await page.screenshot({ path: `${folder}/full-${width}-${textStep}-${contrast}.png` });
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, 100000);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY)).toBeLessThanOrEqual(1);
    await expect(page.locator('[data-testid="more-below"][data-shown="true"]')).toHaveCount(0);
    await page.screenshot({ path: `${folder}/end-${width}-${textStep}-${contrast}.png` });
    for (const state of ["empty", "empty-old", "failure", "stale"]) {
      await page.goto(APP + "ops/alarms?fixture=" + state);
      if (state === "empty") await expect(page.getByText(/No alarms since recording began on/)).toBeVisible();
      if (state === "empty-old") await expect(page.getByText("No alarms in the last 30 days.")).toBeVisible();
      if (state === "failure") await expect(page.getByRole("heading", { name: "I can't read the alarms right now" })).toBeVisible();
      if (state === "stale") await expect(page.getByRole("heading", { name: "This list may be out of date" })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${folder}/${state}-${width}-${textStep}-${contrast}.png` });
    }
  });
}

test("597 real touch scrolling to the end clears More below", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP + "ops/alarms?fixture=full");
  await expect(page.locator('[data-testid="more-below"][data-shown="true"]')).toBeVisible();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const remaining = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY);
  for (let swipe = 0; swipe < 30 && await remaining() > 1; swipe++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y: 720 }] });
    for (const y of [620, 510, 400, 290, 180]) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await page.waitForTimeout(100);
  }
  await expect.poll(remaining).toBeLessThanOrEqual(1);
  await expect(page.locator('[data-testid="more-below"][data-shown="true"]')).toHaveCount(0);
});

test("597 permitted page does not acknowledge a regional privacy notice", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.setExtraHTTPHeaders({ "x-vercel-ip-country": "CA", "x-vercel-ip-country-region": "BC" });
  await page.goto(APP + "ops/alarms?fixture=full");
  await expect(page.getByRole("heading", { name: "Alarms", exact: true })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-privacy-panel", "true");
  await expect(page.locator('[data-testid="more-below"][data-shown="true"]')).toBeVisible();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem("mch.privacyNotice"))).toBeNull();
  await page.goto(APP + "ops/alarms");
  await expect(page.getByTestId("privacy-notice")).toBeVisible();
});

test("597 other receiving aliases and forged forwarded host fail closed", async () => {
  const { readAlarmPanel } = await import("../lib/server/scam-check/alarm-panel-read");
  const env = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "ops-alarms", VERCEL_BRANCH_URL: "canonical.vercel.app" };
  let reads = 0, probes = 0;
  const store = { async readStart() { reads++; return Date.now(); }, async createStart() { return false; },
    async read() { return null; }, async compareAndSet() { return false; }, async list() { reads++; return []; } };
  const fetcher: typeof fetch = async input => { probes++; return new Response(null, { status: 302, headers: { location: "https://vercel.com/sso-api?url=" + encodeURIComponent(String(input)) } }); };
  expect(await readAlarmPanel(store, { env, fetcher, receivingHost: "other.vercel.app" } as any)).toBeNull();
  expect(await readAlarmPanel(store, { env, fetcher, receivingHost: "other.vercel.app", forwardedHost: "canonical.vercel.app" } as any)).toBeNull();
  expect(reads).toBe(0);
  expect(probes).toBe(0);
});
