import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Issue 536: if reading "someone to call" fails, a saved call must still open
// with its notes, warning and buttons. Only the part that needs that person is left out.

const CALL = {
  id: "s536-saved",
  startTime: "2026-12-28T16:00:00.000Z",
  length: 360,
  title: 'Call from "the phone company"',
  about: ["Said the account would be cut off today.", "Offered a credit."],
  notes: [],
  fullText: "Caller: we will cut off today.",
  verdict: "stop" as const,
  reasons: [{ quote: "cut off today", why: "Rushing you." }],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};

async function seedSavedCall(page: Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (record) => {
    const db = (window as unknown as {
      __myCallHelperDb: {
        setHelper(h: unknown): Promise<void>;
        putCall(c: unknown): Promise<void>;
      };
    }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
    await db.putCall(record);
  }, CALL);
}

async function failHelperReads(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __failHelperGet?: boolean }).__failHelperGet = true;
    const orig = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = function get(query: IDBValidKey | IDBKeyRange) {
      if ((window as unknown as { __failHelperGet?: boolean }).__failHelperGet && this.name === "helper") {
        throw new DOMException("Forced helper read failure", "UnknownError");
      }
      return orig.call(this, query);
    };
  });
}

test("a saved call still opens when reading someone to call fails", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await seedSavedCall(page);
  await failHelperReads(page);
  await page.goto(`${APP}call?id=${CALL.id}`);
  await waitForHydration(page);

  await expect(page.getByTestId("call-summary")).toBeVisible();
  await expect(page.getByTestId("call-title")).toHaveText(CALL.title);
  await expect(page.getByTestId("verdict-card")).toBeVisible();
  await expect(page.getByTestId("verdict-card").getByRole("heading")).toHaveText("Scam warning");
  await expect(page.getByText("Said the account would be cut off today.")).toBeVisible();
  await expect(page.getByText("Rushing you.")).toBeVisible();
  await expect(page.getByTestId("call-more")).toBeVisible();

  await page.getByTestId("call-more").click();
  await expect(page.getByTestId("change-name")).toBeVisible();
  await expect(page.getByTestId("menu-read-aloud")).toBeVisible();
  await expect(page.getByTestId("delete-call")).toBeVisible();
  await expect(page.getByTestId("email-helper")).toHaveCount(0);
  await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
});
