import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Issue 393: the app asks the browser to keep saved calls, a refused ask never
// blocks the next call, and Help uses the designer sentence from comment 8098440652.

const DESIGNER =
  "Your notes are saved on this device, in this browser, and nowhere else. I ask the browser to keep them, but it can still clear them, for example if you clear your browsing history or the device runs out of space.";
const RESEND =
  "If you've added a person, my emails to them can quote the call. Those emails go through a company called Resend.";

const CALL = {
  id: "keep-calls-1",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 120,
  title: "Call from the doctor",
  about: ["Asked about Thursday."],
  notes: ["They asked about Thursday."],
  fullText: "Doctor: Your appointment is Thursday.",
  verdict: "ok" as const,
  reasons: [],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

async function spyPersist(page: import("@playwright/test").Page, result: boolean | "throw" = true) {
  await page.addInitScript((mode) => {
    const w = window as unknown as { __persistAsks: number };
    w.__persistAsks = 0;
    const storage = navigator.storage;
    if (!storage) return;
    storage.persist = async () => {
      w.__persistAsks += 1;
      if (mode === "throw") throw new Error("persist refused");
      return mode;
    };
  }, result);
}

async function persistAsks(page: import("@playwright/test").Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __persistAsks?: number }).__persistAsks ?? 0);
}

async function seedCall(page: import("@playwright/test").Page, call: typeof CALL) {
  await page.evaluate(async (record) => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall(record);
  }, call);
}

test("after a call is saved, the app has asked the browser to keep storage", async ({ page }) => {
  await spyPersist(page, true);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await seedCall(page, CALL);
  await expect.poll(() => persistAsks(page)).toBeGreaterThan(0);
});

test("a refused ask does not stop the next call", async ({ page }) => {
  await spyPersist(page, false);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await seedCall(page, CALL);
  await expect.poll(() => persistAsks(page)).toBeGreaterThan(0);
  await seedCall(page, { ...CALL, id: "keep-calls-2", title: "Call from the bank" });
  await page.reload();
  await waitForHydration(page);
  await expect(page.getByTestId("call-row")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Start listening" })).toBeVisible();
});

test("Help shows the designer sentence and the Resend sentence right after it", async ({ page }) => {
  await page.goto("/help#recorded");
  await waitForHydration(page);
  const article = page.getByTestId("help-article");
  await expect(article).toContainText(DESIGNER);
  await expect(article).toContainText(RESEND);
  const text = await article.innerText();
  const at = text.indexOf(DESIGNER);
  expect(at, "designer sentence is on Help").toBeGreaterThanOrEqual(0);
  const after = text.slice(at + DESIGNER.length).trimStart();
  expect(after.startsWith(RESEND), "Resend sentence follows the designer sentence").toBe(true);
});

test("Help pictures at 390x844 100% and 320x568 200%", async ({ page }) => {
  const dir = process.env.MCH_393_PICS;
  test.skip(!dir, "pictures only when MCH_393_PICS is set");
  if (!dir) return;
  for (const shot of [
    { width: 390, height: 844, textStep: 0, name: "393-help-390x844-100.png" },
    { width: 320, height: 568, textStep: 4, name: "393-help-320x568-200.png" },
  ] as const) {
    await page.setViewportSize({ width: shot.width, height: shot.height });
    await seedSettings(page, { textStep: shot.textStep, contrast: "normal" });
    await page.goto("/help#recorded");
    await waitForHydration(page);
    const answer = page.getByTestId("help-a-recorded");
    await expect(answer).toContainText(DESIGNER);
    await answer.locator("p").filter({ hasText: "nowhere else" }).evaluate((el) => {
      el.scrollIntoView({ block: "center" });
    });
    fs.mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, shot.name) });
  }
});
