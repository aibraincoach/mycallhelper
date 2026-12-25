import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";

// Issue 442: old saved calls without a fullText field must not crash My calls
// (list-line.ts) or the saved call page (CallScreen). Written straight into
// IndexedDB, bypassing putCall, the way an old record sits on disk.

async function seedRaw(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const req = indexedDB.open("mycallhelper");
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    try {
      await new Promise<void>((res, rej) => {
        const tx = db.transaction("calls", "readwrite");
        tx.objectStore("calls").put({
          id: "old-no-text",
          startTime: new Date().toISOString(),
          length: 60,
          title: "Call from 555-0142",
          about: [],
          notes: [],
          verdict: "ok",
          reasons: [],
          todoStates: {},
          falseAlarm: false,
          hungUp: false,
        });
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
    } finally {
      db.close();
    }
  });
}

test("442 old record without fullText: list and saved page render", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedRaw(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await expect(page.getByTestId("call-row").filter({ hasText: "Call from 555-0142" })).toHaveCount(1);
  await page.goto(`${APP}call?id=old-no-text`);
  await waitForHydration(page);
  await expect(page.getByTestId("verdict-card")).toBeVisible();
});
