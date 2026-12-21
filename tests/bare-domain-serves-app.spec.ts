import { expect, test } from "@playwright/test";

// The bare domain shows the app itself (no redirect) and it works from there.
test("the bare domain serves the app and the sample call starts", async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? "http://127.0.0.1:3100").origin;
  const res = await page.goto(`${origin}/`);
  expect(res?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe("/");
  await page.getByRole("link", { name: /sample call/i }).first().click();
  await expect(page).toHaveURL(/\/mycallhelper\/listening/);
});
