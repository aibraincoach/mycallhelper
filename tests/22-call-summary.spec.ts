import { expect, test } from "./fixtures";
import { APP } from "./helpers";

test("call summary screen after a stubbed summary request", async ({ page }) => {
  // Issue 168: hold the stubbed summary until the writing line has been seen; answered at once,
  // the finished summary could replace the writing line before the test looked for it.
  let releaseSummary!: () => void;
  const summaryHeld = new Promise<void>((resolve) => {
    releaseSummary = resolve;
  });
  await page.route("**/mycallhelper/api/summary", async (route) => {
    await summaryHeld;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        title: 'Call from "Sample"',
        about: ["Appointment scheduling"],
        verdict: "ok",
        reasons: [],
        todo: ["Write the date down"],
      }),
    });
  });

  await page.goto(APP);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.putCall({
      id: "call-summary-1",
      startTime: new Date().toISOString(),
      length: 120,
      title: "",
      about: [],
      notes: [],
      fullText: "We agreed on Thursday at two pm.",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  });

  await page.goto(`${APP}call?id=call-summary-1&writing=1`);
  await expect(page.getByTestId("call-writing")).toContainText("Writing your summary…");
  releaseSummary();
  await expect(page.getByTestId("call-title")).toHaveText('Call from "Sample"', { timeout: 15_000 });
  await expect(page.getByTestId("verdict-card")).toContainText("No warning signs.");
});