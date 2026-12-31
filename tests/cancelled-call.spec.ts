import { settledCallPress } from "./listening-script";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW } from "./no-paid-calls";

test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_ALLOW] }, allowedConsoleErrors: [/status of 503/] });

async function start(page: import("@playwright/test").Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
}

test("Cancel while connecting: My calls lists no call", async ({ page }) => {
  await page.route("**/api/transcription/secret", () => {});
  await start(page);
  await settledCallPress(page.getByTestId("cancel-connecting"));
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  expect(await page.evaluate(async()=> (await (window as any).__myCallHelperDb.getAllCalls()).length)).toBe(0);
});

test("Close after a failed start: My calls lists no call", async ({ page }) => {
  await page.route("**/api/transcription/secret", (r) => r.fulfill({ status: 503, body: "{}" }));
  await start(page);
  await settledCallPress(page.getByTestId("connect-close"));
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  expect(await page.evaluate(async()=> (await (window as any).__myCallHelperDb.getAllCalls()).length)).toBe(0);
});

test("a call with words, reloaded and then cancelled, is kept", async ({ page }) => {
  await page.route("**/api/transcription/secret", () => {});
  await start(page);
  await page.getByTestId("cancel-connecting").waitFor({ timeout: 20_000 });
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { getCall(id: string): Promise<object>; putCall(c: object): Promise<void> } }).__myCallHelperDb;
    const call = await db.getCall(sessionStorage.getItem("mch.activeCall")!);
    await db.putCall({ ...call, fullText: "Hello, this is Kevin." });
  });
  await page.reload();
  await settledCallPress(page.getByTestId("cancel-connecting"));
  await page.goto(MY_CALLS);
  await expect(page.getByTestId("call-row")).toHaveCount(1, { timeout: 15_000 });
});
