import { expect, test } from "./fixtures";
import { APP, proofPath } from "./helpers";

test("the app runs at the root and shows the placeholder My calls screen", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const res = await page.goto(APP);
  expect(res?.status()).toBe(200);

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("top-bar")).toBeVisible();
  await expect(page.getByTestId("top-bar-title")).toHaveText("My Call Helper");
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  await expect(page.getByTestId("helper-line")).toHaveCount(0);

  // The root is the app itself, not a 404 or a redirect.
  const root = await page.request.get("/", { maxRedirects: 0 });
  expect(root.status()).toBe(200);
  expect(root.headers()["location"]).toBeUndefined();

  await page.goto(APP);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await page.screenshot({ path: proofPath("01-app-runs-placeholder.png"), fullPage: true });
});
