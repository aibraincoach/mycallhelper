import { expect, test } from "./fixtures";
import { MY_CALLS, waitForHydration } from "./helpers";
import type { CallRecord } from "../lib/db";

test("395 My calls search finds a word shown only in the saved call's about lines", async ({ page }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  const call: CallRecord = {
    id: "395-about",
    startTime: new Date().toISOString(),
    length: 120,
    title: "Appointment reminder",
    about: ["The appointment was arranged for Thursday."],
    notes: ["The office called to arrange an appointment."],
    fullText: "Hello, this is the office calling about your appointment.",
    verdict: "ok",
    checked: true,
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
  };
  await page.evaluate(async (call) => {
    const db = (window as unknown as {
      __myCallHelperDb: { putCall(call: CallRecord): Promise<void> }
    }).__myCallHelperDb;
    await db.putCall({ ...call, checkedUpTo: call.fullText.length });
    for(let i=0;i<5;i++) await db.putCall({
      ...call,
      id: `395-other-${i}`,
      title: "Bank enquiry",
      about: ["Asked about opening hours."],
    });
  }, call);
  await page.reload();
  await expect(page.getByTestId("call-row")).toHaveCount(6);
  await page.getByTestId("call-row").filter({ hasText: call.title }).click();
  await expect(page.getByRole("heading", { name: "What was said" })).toBeVisible();
  await expect(page.getByText(call.about[0], { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("call-row")).toHaveCount(6);
  await page.getByTestId("search-button").click();
  await page.getByTestId("call-search-input").fill("Thursday");
  await expect(page.getByTestId("call-row")).toHaveCount(1);
  await expect(page.getByTestId("call-row").first()).toContainText(call.title);
});
