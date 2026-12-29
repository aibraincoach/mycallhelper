import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import type { CallRecord } from "../lib/db";

const before = process.env.MCH_V5_BEFORE === "1";
test.use({ helperEmailLive: false });
const sizes = [{ width: 390, height: 844, step: 0 }, { width: 1366, height: 768, step: 0 }, { width: 320, height: 568, step: 4 }] as const;

for (const { width, height, step } of sizes) {
  test(`V5 My calls and saved call ${width}x${height} at ${100 + step * 25}%`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const capture = async (name: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${width}x${height}-${100 + step * 25}.png`), animations: "disabled" });
      if (!before) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await expect(page.getByTestId("call-list-empty")).toBeVisible();
    await capture("my-calls-empty");
    const now = new Date(); now.setHours(12, 15, 0, 0);
    const records = [
      { id: "v5-stop", title: "Call from the bank?", verdict: "stop", checked: true, days: 0 },
      { id: "v5-careful", title: "Phone company", verdict: "careful", checked: true, days: 0 },
      { id: "v5-ok", title: "Call from the doctor", verdict: "ok", checked: true, days: 1 },
      { id: "v5-unknown", title: "Unknown number", verdict: "ok", checked: false, days: 2 },
    ] as const;
    const saved: CallRecord[] = records.map((item, i) => ({
      id: item.id, title: item.title, verdict: item.verdict, checked: item.checked,
      startTime: new Date(now.getTime() - item.days * 86400000 - i * 3600000).toISOString(), length: 720 - i * 60,
      about: ["The caller said he was from the bank.", "They asked for the code from a text."],
      notes: ["Asks if you are at home.", "Asks you to read him a code."], fullText: "I am calling from your bank. Read me the code we texted you.",
      segments: [{ at: 5, text: "I am calling from your bank." }, { at: 25, text: "Read me the code we texted you." }],
      reasons: item.verdict === "ok" ? [] : [{ quote: "Read me the code we texted you", why: "A real bank never asks for a code." }],
      todoStates: { "Call your bank on the number on your card.": false }, falseAlarm: false, hungUp: item.verdict === "stop", summaryFailed: false,
    }));
    await page.evaluate(async calls => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: CallRecord): Promise<void>; setHelper(helper: { name: string; email: string; phone: string }): Promise<void> } }).__myCallHelperDb;
      for (const call of calls) await db.putCall(call);
      await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    }, saved);
    await page.reload();
    await expect(page.getByTestId("call-row")).toHaveCount(4);
    await capture("my-calls");
    await page.getByTestId("call-row").filter({ hasText: "Call from the bank?" }).click();
    await expect(page.getByTestId("call-title")).toHaveText("Call from the bank?");
    await expect(page.getByTestId("verdict-card")).toBeVisible();
    await capture("saved-call");
    if (!before) {
      await expect(page.getByTestId("call-summary")).toHaveAttribute("data-v5-screen", "");
      await expect(page.getByTestId("verdict-card")).toHaveCSS("background-color", "rgb(180, 35, 24)");
    }
    if (before || width < 1024) {
      await page.getByRole(before ? "tab" : "button", { name: "Everything said", exact: true }).click();
      await expect(page.getByTestId("saved-full-text")).toContainText("Read me the code");
      await capture("saved-transcript");
    }
  });
}

test.describe("My calls with no persisted onboarding flag", () => {
  test.use({ returningVisitor: false });
  test("saved calls allow direct entry and reload without writing firstVisitDone", async ({ page }) => {
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(call: CallRecord): Promise<void> } }).__myCallHelperDb;
      await db.putCall({ id: "v5-reload", title: "Saved call", startTime: new Date().toISOString(), length: 60,
        about: ["A safe call"], notes: ["A note"], fullText: "Hello", verdict: "ok", checked: true,
        reasons: [], todoStates: {}, falseAlarm: false, hungUp: false, summaryFailed: false });
      localStorage.removeItem("mch.firstVisitDone");
    });
    await page.goto(MY_CALLS);
    await expect(page.getByTestId("call-row")).toHaveText(/Saved call/);
    expect(await page.evaluate(() => localStorage.getItem("mch.firstVisitDone"))).toBeNull();
    await page.reload();
    await expect(page.getByTestId("call-row")).toHaveText(/Saved call/);
    expect(await page.evaluate(() => localStorage.getItem("mch.firstVisitDone"))).toBeNull();
  });
});
