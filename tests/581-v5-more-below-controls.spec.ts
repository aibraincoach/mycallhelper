import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";

const saved = {
  id: "cue-control", title: "Bank check", startTime: "2026-12-20T10:00:00.000Z", length: 40,
  about: ["The caller said they were from the bank.", "They asked about an account."], notes: [],
  fullText: "The caller asked about a bank account.", verdict: "stop", checked: true, summaryFailed: false,
  reasons: [{ why: "That code unlocks your account." }], todoStates: { "Check the account.": false, "Keep the message.": false }, falseAlarm: false, hungUp: true,
};

async function seed(page: Page, count: number) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async ({ record, count }) => {
    const db = (window as any).__myCallHelperDb;
    for (let i = 0; i < count; i++) await db.putCall({ ...record, id: `${record.id}-${i}`, title: `${record.title} ${i}` });
  }, { record: saved, count });
}

async function expectRow(page: Page) {
  const cue = page.getByTestId("more-below");
  await expect(cue).toHaveAttribute("data-shown", "true");
  await expect(cue).toHaveAttribute("data-mode", "row");
  const row = await cue.evaluate(el => {
    const button = el.querySelector("button")!;
    const box = button.getBoundingClientRect();
    return { height: box.height, fade: getComputedStyle(el, "::before").display,
      hit: el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)) };
  });
  expect(row.height).toBeGreaterThanOrEqual(48);
  expect(row.fade).toBe("none");
  expect(row.hit).toBe(true);
  await cue.getByRole("button", { includeHidden: true }).click();
  await expect(cue).toHaveAttribute("data-shown", "false");
}

test("a saved to-do row at the cue edge gets the row, then the checkbox is reachable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 1);
  await page.goto(`${APP}call?id=${saved.id}-0`);
  const checkbox = page.getByRole("checkbox").nth(1);
  await expect(checkbox).toBeVisible();
  const label = (await checkbox.locator("..").boundingBox())!;
  await page.setViewportSize({ width: 390, height: Math.ceil(label.y + label.height / 2 + 28) });
  await expectRow(page);
  await checkbox.scrollIntoViewIfNeeded();
  await checkbox.check();
  await expect(checkbox).toBeChecked();
});

test("a My calls hit row at the cue edge gets the row, then opens normally", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, 7);
  await page.reload();
  await expect(page.getByTestId("call-row")).toHaveCount(7);
  const target = page.getByTestId("call-row").nth(2);
  const row = (await target.boundingBox())!;
  const dock = (await page.getByTestId("start-card").boundingBox())!;
  await page.setViewportSize({ width: 390, height: Math.ceil(row.y + row.height / 2 + dock.height + 28) });
  await expectRow(page);
  await target.click();
  await expect(page.getByTestId("call-summary")).toBeVisible();
});

test("a link in a front-page sentence at the cue edge gets the row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(APP);
  const link = page.locator('a[href="https://holdoncheckfirst.org"]');
  await expect(link).toBeVisible();
  const target = (await link.boundingBox())!;
  const dock = (await page.locator('[data-v5-page-dock]').boundingBox())!;
  await page.setViewportSize({ width: 390, height: Math.ceil(target.y + target.height / 2 + dock.height + 28) });
  await expectRow(page);
  await link.scrollIntoViewIfNeeded();
  await expect(link).toBeInViewport();
});
