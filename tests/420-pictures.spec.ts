import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";

// Issue 420 pictures (not run yet): the saved call and its row in My calls at
// 390x844 100% and 200%, 320x568 200% and 1366x768 100%.

async function seed(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall({
      id: "silent-pic",
      startTime: new Date().toISOString(),
      length: 60,
      title: "Call from 555-0123",
      about: [],
      notes: [],
      fullText: "",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  });
}

const CELLS = [
  { name: "390x844-100", width: 390, height: 844, step: 0 },
  { name: "390x844-200", width: 390, height: 844, step: 4 },
  { name: "320x568-200", width: 320, height: 568, step: 4 },
  { name: "1366x768-100", width: 1366, height: 768, step: 0 },
] as const;

for (const c of CELLS) {
  test(`420 pictures ${c.name}: row and saved call`, async ({ page }) => {
    await page.setViewportSize({ width: c.width, height: c.height });
    await seedSettings(page, { textStep: c.step, contrast: "normal" });
    await seed(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const row = page.getByTestId("call-row").filter({ hasText: "Call from 555-0123" });
    await expect(row.getByTestId("call-row-label")).toHaveText("Nothing heard");
    await page.screenshot({ path: proofPath(`420-nothing-heard/row-${c.name}.png`) });
    await page.goto(`${APP}call?id=silent-pic`);
    await waitForHydration(page);
    await expect(page.getByTestId("verdict-card").getByText("I didn't hear anything")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: proofPath(`420-nothing-heard/call-${c.name}.png`), fullPage: true });
  });
}
