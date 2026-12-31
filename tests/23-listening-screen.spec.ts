import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, settledCallPress } from "./listening-script";
import { QUIET_CARD } from "../lib/listening/hearing";

// Wave C: the listening screen's three states, offline (scripted source,
// scripted /api/check; no paid calls).

const PEEK = process.env.PEEK_DIR;

for (const size of [
  { name: "ipad-landscape", width: 1180, height: 820 },
  { name: "phone", width: 360, height: 780 },
]) {
  test(`peek: calm -> careful -> STOP on ${size.name}`, async ({ page }) => {
    test.skip(!PEEK, "set PEEK_DIR to capture");
    await page.setViewportSize({ width: size.width, height: size.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.screenshot({ path: `${PEEK}/${size.name}-calm.png` });
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await page.screenshot({ path: `${PEEK}/${size.name}-careful.png` });
    await say(page, SAMPLE_LINES[2]);
    await say(page, SAMPLE_LINES[3]);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: `${PEEK}/${size.name}-stop.png` });
  });
}

test("phone 200% calm: the can't-hear message takes priority until sound returns", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder: true });
  await say(page, SAMPLE_LINES[0]);
  const reminder = page.getByTestId("recording-reminder");
  await expect(reminder).toBeVisible();
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"));
  // V5 section 11: the quiet card takes the single status slot until sound returns.
  await expect(reminder).toHaveCount(0);
  // Slice 57 (issue 178): in calm the quiet card shows, not "No warning signs".
  await expect(page.getByTestId("status-quiet")).toBeVisible();
  // Visible, not only in the markup (issue 197): the heading and the action always show.
  await expect(page.getByTestId("status-quiet").getByRole("heading")).toHaveText(QUIET_CARD.title);
  await expect(page.getByTestId("status-quiet").getByRole("heading")).toBeVisible();
  const fix = page.getByTestId("status-quiet").locator(":scope > p");
  await expect(fix).toHaveText("Please turn up your phone's speaker or move the phone closer. I can't check for warning signs until I can hear it.");
  await expect(fix).toBeVisible();
  await expect(page.getByTestId("status-ok")).toHaveCount(0);
  await expect(page.getByTestId("said-it")).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("hearing"));
  await expect(reminder).toBeVisible();
  await expect(page.getByTestId("said-it")).toBeVisible();
});

test("phone 175% calm: reminder hides on careful and STOP; returns after false alarm until I said it", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await seedSettings(page, { textStep: 3, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder: true });
  const reminder = page.getByTestId("recording-reminder");

  await say(page, SAMPLE_LINES[0]);
  await expect(reminder).toBeVisible();

  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible();
  await expect(reminder).toHaveCount(0);

  await say(page, SAMPLE_LINES[2]);
  await say(page, SAMPLE_LINES[3]);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
  await expect(reminder).toHaveCount(0);

  await settledCallPress(page.getByTestId("false-alarm"));
  await expect(reminder).toBeVisible();

  await settledCallPress(page.getByRole("button", { name: "I said it" }));
  await expect(reminder).toHaveCount(0);
  await expect(page.getByTestId("tip-card")).toBeVisible();
});
