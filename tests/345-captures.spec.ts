import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Temporary capture run for PR #345: real beside sample at 390x844 and
// 1440x900. Deleted after the captures land on the PR.
async function stubSummary(page: import("@playwright/test").Page, title: string) {
  await page.route("**/api/summary", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, title, about: [], verdict: "stop", reasons: [], todo: [] }),
    }),
  );
}

for (const size of [
  { name: "390x844", width: 390, height: 844 },
  { name: "1440x900", width: 1440, height: 900 },
]) {
  test(`capture ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (h) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.setHelper(h);
    }, SARAH);
    await routeChecks(page, sampleReply);
    await stubSummary(page, "Sample call");
    // Sample through the demo link so the start is remembered.
    await page.getByTestId("try-sample-call").click();
    await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
    await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
    await page.getByTestId("listening-pill").waitFor();
    await page.waitForFunction(
      () => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript,
    );
    // Calm: the tip card before the first line lands.
    await page.screenshot({ path: `/tmp/345-captures/sample-calm-${size.name}.png` });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: `/tmp/345-captures/sample-careful-${size.name}.png` });
    for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: `/tmp/345-captures/sample-stop-${size.name}.png` });
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: `/tmp/345-captures/sample-saved-${size.name}.png`, fullPage: true });
  });
}

test("capture real 1440x900", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (h) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper(h);
  }, SARAH);
  await routeChecks(page, sampleReply);
  await stubSummary(page, "Call");
  await openScripted(page);
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await page.screenshot({ path: "/tmp/345-captures/real-stop-1440x900.png" });
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: "/tmp/345-captures/real-saved-1440x900.png", fullPage: true });
});
