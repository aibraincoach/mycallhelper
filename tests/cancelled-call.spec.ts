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
  await page.getByTestId("cancel-connecting").click({ timeout: 20_000 });
  await expect(page.getByTestId("try-sample-call")).toBeVisible({ timeout: 15_000 });
});

test("Close after a failed start: My calls lists no call", async ({ page }) => {
  await page.route("**/api/transcription/secret", (r) => r.fulfill({ status: 503, body: "{}" }));
  await start(page);
  await page.getByTestId("connect-close").click({ timeout: 25_000 });
  await expect(page.getByTestId("try-sample-call")).toBeVisible({ timeout: 15_000 });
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
  await page.getByTestId("cancel-connecting").click({ timeout: 20_000 });
  await page.goto(MY_CALLS);
  await expect(page.getByTestId("call-row")).toHaveCount(1, { timeout: 15_000 });
});
