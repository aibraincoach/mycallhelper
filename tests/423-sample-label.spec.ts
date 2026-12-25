import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Issue 423 (designer's answer on #345): the line under a saved sample's title
// starts with "Sample call ·", and so does the second line of its My calls row.
// If the title itself is "Sample call", it is not repeated. A real call never
// shows the label. French and Spanish use the existing myCalls.sampleTitle.

async function seedCall(
  page: import("@playwright/test").Page,
  record: Record<string, unknown>,
): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (call) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(call);
  }, record);
}

function sample(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    startTime: new Date().toISOString(),
    length: 120,
    about: [],
    notes: ["First note."],
    fullText: "Full call text.",
    verdict: "careful",
    reasons: [{ quote: "read me the code", why: "They want your code." }],
    todoStates: {},
    falseAlarm: false,
    hungUp: true,
    demo: true,
    ...over,
  };
}

test.describe("423 sample label", () => {
  test("a sample titled from the call names it under the title and in its row", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page, sample({ id: "lbl-renamed", title: "Call from the bank" }));
    await page.goto(`${APP}call?id=lbl-renamed`);
    await waitForHydration(page);
    await expect(page.getByTestId("call-title")).toHaveText("Call from the bank");
    const meta = await page.getByTestId("call-facts").textContent();
    expect(meta ?? "", "saved meta starts with the sample label").toMatch(/^Sample call · /);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const row = page.getByTestId("call-row").filter({ hasText: "Call from the bank" });
    // The row title already says "Sample call" (listTitle), so nothing is repeated.
    await expect(row.getByText("Sample call", { exact: true })).toHaveCount(1);
  });

  test("a sample titled Sample call shows no label", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page, sample({ id: "lbl-plain", title: "Sample call" }));
    await page.goto(`${APP}call?id=lbl-plain`);
    await waitForHydration(page);
    await expect(page.getByTestId("call-facts").getByTestId("sample-label")).toHaveCount(0);
    const meta = await page.getByTestId("call-facts").textContent();
    expect(meta ?? "", "saved meta drops the label").not.toContain("Sample call");
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const row = page.getByTestId("call-row").filter({ hasText: "Sample call" });
    await expect(row.getByText("Sample call", { exact: true })).toHaveCount(1);
  });

  test("a real call never shows the label", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    const real = sample({ id: "lbl-real", title: "Call from 555-0123", demo: undefined });
    delete (real as Record<string, unknown>).demo;
    await seedCall(page, real);
    await page.goto(`${APP}call?id=lbl-real`);
    await waitForHydration(page);
    await expect(page.getByTestId("call-facts").getByTestId("sample-label")).toHaveCount(0);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await expect(page.getByTestId("call-row").getByTestId("sample-label")).toHaveCount(0);
  });
});
