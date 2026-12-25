import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// TEMPORARY, UNTRACKED retake run for PR #412: every capture waits for the
// card fade to finish and fonts to load first. Delete before committing.
const PROOF = "/home/ubuntu/Projects/mycallhelper-worktrees/builder-345/proof/345-sample-matches-real";

/**
 * Wait until one card's own entrance fade has finished and the fonts are in.
 * Scoped to the card because the screen always animates something (the
 * listening waves), so a whole-document wait never settles.
 */
async function settledCard(page: import("@playwright/test").Page, testid: string) {
  const el = page.getByTestId(testid);
  await el.waitFor();
  await page.waitForFunction(
    (id) => {
      const node = document.querySelector(`[data-testid="${id}"]`);
      return !!node && node.getAnimations().every((a) => a.playState === "finished" || a.playState === "idle");
    },
    testid,
    { timeout: 15_000 },
  );
}

async function settledFonts(page: import("@playwright/test").Page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function stubSummary(page: import("@playwright/test").Page, title: string) {
  await page.route("**/api/summary", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, title, about: [], verdict: "stop", reasons: [], todo: [] }),
    }),
  );
}

async function seedSarah(page: import("@playwright/test").Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (h) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper(h);
  }, SARAH);
}

test("retake sample 390x844", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seedSarah(page);
  await routeChecks(page, sampleReply);
  await stubSummary(page, "Sample call");
  await page.getByTestId("try-sample-call").click();
  await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
  await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
  await page.getByTestId("listening-pill").waitFor();
  await page.waitForFunction(
    () => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript,
  );
  await settledCard(page, "tip-card");
  await page.screenshot({ path: `${PROOF}/sample-calm-390x844.png` });
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await settledCard(page, "status-careful");
  await page.screenshot({ path: `${PROOF}/sample-careful-390x844.png` });
  for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await settledCard(page, "status-stop");
  await page.screenshot({ path: `${PROOF}/sample-stop-390x844.png` });
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
  await settledFonts(page);
  await page.screenshot({ path: `${PROOF}/sample-saved-call.png`, fullPage: true });
  await page.screenshot({ path: `${PROOF}/sample-saved-390x844.png`, fullPage: true });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.screenshot({ path: `${PROOF}/sample-my-calls.png`, fullPage: true });
});

test("retake sample 1440x900", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seedSarah(page);
  await routeChecks(page, sampleReply);
  await stubSummary(page, "Sample call");
  await page.getByTestId("try-sample-call").click();
  await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
  await page.goto(`${APP}listening?demoSample=1&audioSource=script`);
  await page.getByTestId("listening-pill").waitFor();
  await page.waitForFunction(
    () => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript,
  );
  await settledCard(page, "tip-card");
  await page.screenshot({ path: `${PROOF}/sample-calm-1440x900.png` });
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  await settledCard(page, "status-careful");
  await page.screenshot({ path: `${PROOF}/sample-careful-1440x900.png` });
  for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await settledCard(page, "status-stop");
  await page.screenshot({ path: `${PROOF}/sample-stop-1440x900.png` });
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
  await settledFonts(page);
  await page.screenshot({ path: `${PROOF}/sample-saved-1440x900.png`, fullPage: true });
});

test("retake real both sizes", async ({ page }) => {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seedSarah(page);
  await routeChecks(page, sampleReply);
  await stubSummary(page, "Call");
  for (const size of [
    { name: "390x844", width: 390, height: 844 },
    { name: "1440x900", width: 1440, height: 900 },
  ]) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await openScripted(page);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    if (size.width === 1440) {
      await settledCard(page, "status-stop");
      await page.screenshot({ path: `${PROOF}/real-stop-1440x900.png` });
    }
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await settledFonts(page);
    if (size.width === 1440) {
      await page.screenshot({ path: `${PROOF}/real-saved-1440x900.png`, fullPage: true });
    } else {
      await page.screenshot({ path: `${PROOF}/real-saved-call.png`, fullPage: true });
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.screenshot({ path: `${PROOF}/real-my-calls.png`, fullPage: true });
    }
  }
});
