import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";

// Slice 23 (#84, date half): My calls always shows which day its calls are from.
const base = { length: 120, about: ["A call."], notes: [], fullText: "", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: true };
const daysAgo = (d: number, hour = 10) => {
  const t = new Date();
  t.setDate(t.getDate() - d);
  t.setHours(hour, 0, 0, 0);
  return t;
};
const weekdayHeading = (d: Date) => d.toLocaleDateString("en-US", { weekday: "long", day: "numeric", month: "long" });

async function seed(page: Page, calls: Array<{ id: string; at: Date }>) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(
    async ([list, b]) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      for (const c of list) await db.putCall({ ...b, id: c.id, title: `Call ${c.id}`, startTime: c.at });
    },
    [calls.map((c) => ({ id: c.id, at: c.at.toISOString() })), base] as const,
  );
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row").first()).toBeVisible();
}

const headings = (page: Page) => page.getByTestId("call-day-group").locator("h2");

test("calls all from one older day: the day is shown", async ({ page }) => {
  const day = daysAgo(3);
  await seed(page, [
    { id: "a", at: day },
    { id: "b", at: daysAgo(3, 15) },
  ]);
  await page.screenshot({ path: "proof/call-list-date/after-one-older-day.png" });
  await expect(headings(page)).toHaveText([weekdayHeading(day)]);
});

test("calls only from today: no heading (the rows say Today)", async ({ page }) => {
  await seed(page, [{ id: "t", at: daysAgo(0, new Date().getHours()) }]);
  await expect(headings(page)).toHaveText(["Today"]);
});

test("calls only from yesterday: no heading (the rows say Yesterday)", async ({ page }) => {
  await seed(page, [{ id: "y", at: daysAgo(1) }]);
  await expect(headings(page)).toHaveText(["Yesterday"]);
});

test("two days: both headings, as before", async ({ page }) => {
  await seed(page, [
    { id: "t", at: daysAgo(0, new Date().getHours()) },
    { id: "o", at: daysAgo(4) },
  ]);
  await expect(headings(page)).toHaveText(["Today", weekdayHeading(daysAgo(4))]);
});
