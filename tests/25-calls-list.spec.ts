import { expect, test } from "./fixtures";
import { APP, proofPath, waitForHydration } from "./helpers";

test("My calls list: groups, search, clear, empty search message", async ({ page }) => {
  await page.goto(APP);
  await waitForHydration(page);
  const now = Date.now();
  const today = new Date(now).toISOString();
  const yesterday = new Date(now - 86_400_000).toISOString();
  await page.evaluate(
    async ({ todayIso, yesterdayIso }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall({
        id: "list-today",
        startTime: todayIso,
        length: 360,
        title: 'Call from "Doctor office"',
        about: ["Mentioned Thursday appointment"],
        notes: [],
        fullText: "Doctor: Your appointment is Thursday.",
        verdict: "ok",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
      await db.putCall({
        id: "list-yesterday",
        startTime: yesterdayIso,
        length: 180,
        title: "Bank fraud line",
        notes: [],
        fullText: "They asked for a verification code.",
        verdict: "stop",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
    },
    { todayIso: today, yesterdayIso: yesterday },
  );
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-day-group").filter({ hasText: "Today" })).toBeVisible();
  await expect(page.getByTestId("call-day-group").filter({ hasText: "Yesterday" })).toBeVisible();
  await expect(page.getByTestId("call-row-label").filter({ hasText: "Scam warning" })).toBeVisible();
  await page.getByTestId("call-search-input").fill("Thursday");
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await page.getByTestId("call-search-clear").click();
  await expect(page.getByTestId("call-row")).toHaveCount(2);
  await page.getByTestId("call-search-input").fill("zzzznotfound");
  await expect(page.getByTestId("call-search-no-results")).toHaveText('No calls match "zzzznotfound".');
  await page.screenshot({ path: proofPath("calls-list-seeded-1180.png"), fullPage: true });
});

test("empty state when no calls stored", async ({ page }) => {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
  });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-list-empty")).toContainText("No calls yet");
  await expect(page.getByTestId("start-card")).toBeVisible();
});