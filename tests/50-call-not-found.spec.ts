import fs from "node:fs";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Slice 33 (Issue 93): a call link opened where the call isn't saved explains itself.

async function expectNotFound(page: import("@playwright/test").Page) {
  const box = page.getByTestId("call-not-found");
  await expect(box.getByRole("heading", { level: 1 })).toHaveText("I'm sorry — I can't find this call.");
  await expect(box.getByText("Calls are saved only on the device that heard them, so this one may live on another screen.")).toBeVisible();
  const go = box.getByRole("link", { name: "Go to My calls" });
  await expect(go).toHaveAttribute("href", "/my-calls");
  await expect(page.getByText("Call not found.")).toHaveCount(0);
  return go;
}

test("a call id this device doesn't have: the page explains, and the button goes to My calls", async ({ page }) => {
  await page.goto(`${APP}call?id=not-on-this-device`);
  const go = await expectNotFound(page);
  await go.click();
  await expect(page).toHaveURL(/\/my-calls$/);
});

test("no call id at all: the same page, at once", async ({ page }) => {
  await page.goto(`${APP}call`);
  await expectNotFound(page);
});

test("a real call still opens", async ({ page }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.putCall({
      id: "call-here",
      startTime: new Date().toISOString(),
      length: 120,
      title: "Dr. Patel's office",
      about: ["Appointment moved to Tuesday at 10."],
      notes: [],
      fullText: "Your appointment moved to Tuesday at 10.",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
  });
  await page.goto(`${APP}call?id=call-here`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Dr. Patel's office");
  await expect(page.getByTestId("call-not-found")).toHaveCount(0);
});

// The saved-call error boards retain the words and action. V5 allows vertical scrolling when large text needs it.
const BOARDS: [string, number, number, number, "normal" | "high"][] = [
  ["missing-ipad", 1180, 820, 0, "normal"],
  ["missing-ipad-hc", 1180, 820, 0, "high"],
  ["missing-ipad-p-200", 820, 1180, 4, "normal"],
  ["missing-laptop-200", 1366, 768, 4, "normal"],
  ["missing-phone-100", 360, 780, 0, "normal"],
  ["missing-phone-200", 360, 780, 4, "normal"],
  ["missing-phone-360x640-200", 360, 640, 4, "normal"],
];
test.describe("boards", () => {
  test.use({ deviceScaleFactor: 2 });
  for (const [id, w, h, step, contrast] of BOARDS) {
    test(id, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
      await seedSettings(page, { textStep: step, contrast });
      await page.goto(`${APP}call?id=abc123`);
      await expectNotFound(page);
      await page.evaluate(() => document.fonts.ready);
      const scroll = await page.evaluate(() => ({
        x: document.documentElement.scrollWidth - innerWidth,
        y: document.documentElement.scrollHeight - innerHeight,
      }));
      expect(scroll.x, "nothing scrolls sideways").toBe(0);
      const go = page.getByTestId("call-not-found-go");
      if (step === 0) {
        expect(scroll.y, "normal text fits the initial page").toBe(0);
        await expect(go).toBeInViewport({ ratio: 0.99 });
      }
      const hiddenAction = await go.evaluate(el => el.getBoundingClientRect().bottom > innerHeight + 1);
      if (hiddenAction) await expect(page.getByTestId("more-below").getByRole("button", { includeHidden: true })).toBeVisible();
      fs.mkdirSync("proof/call-not-found", { recursive: true });
      await page.screenshot({ path: `proof/call-not-found/${id}.png` });
      await go.scrollIntoViewIfNeeded();
      await expect(go).toBeInViewport({ ratio: 0.99 });
    });
  }
});
