import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

test.use({ timezoneId: "America/Denver", viewport: { width: 390, height: 844 } });

const cases = [
  { name: "today just after midnight", now: "2026-12-28T07:03:00Z", start: "2026-12-28T07:01:00Z", day: "Today", time: "12:01 AM" },
  { name: "yesterday across midnight", now: "2026-12-28T07:03:00Z", start: "2026-12-28T06:59:00Z", day: "Yesterday", time: "11:59 PM", proof: true },
  { name: "older call", now: "2026-12-28T07:03:00Z", start: "2026-12-20T22:42:00Z", day: "Sunday, December 20", time: "3:42 PM" },
  { name: "spring clock change", now: "2026-03-09T06:01:00Z", start: "2026-03-08T09:42:00Z", day: "Yesterday", time: "3:42 AM" },
  { name: "autumn clock change", now: "2026-11-02T07:01:00Z", start: "2026-11-01T08:42:00Z", day: "Yesterday", time: "1:42 AM" },
];

for (const scenario of cases) {
  test(scenario.name, async ({ page }, testInfo) => {
    await page.clock.setFixedTime(new Date(scenario.now));
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (startTime) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall({ id: "date-543", startTime, length: 120, title: "Pharmacy call", about: ["Discussed a prescription."], notes: [], fullText: "Discussed a prescription.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: true, summaryFailed: false });
    }, scenario.start);
    await page.reload();
    await expect(page.getByTestId("call-row")).toBeVisible();
    await expect(page.getByTestId("call-day-group")).toContainText(scenario.day);
    await page.goto(`${APP}call?id=date-543`);
    await expect(page.getByTestId("call-title")).toHaveText("Pharmacy call");
    if (scenario.proof) await page.screenshot({ path: testInfo.outputPath("call-page.png") });
    await expect(page.getByTestId("call-facts")).toHaveText(`${scenario.day}, ${scenario.time} · 2 minutes · You hung up`);
  });
}
