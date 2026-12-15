import { expect, test } from "./fixtures";
import { APP, proofPath } from "./helpers";

test("the app runs under /mycallhelper and shows the placeholder My calls screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(APP);

  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByTestId("top-bar")).toBeVisible();
  await expect(page.getByTestId("top-bar-title")).toHaveText("My Call Helper");
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await expect(page.getByTestId("helper-line")).toHaveText("No helper set up. Add a helper");

  // The root is not a second app.
  const root = await page.goto("/");
  expect(root?.status()).toBe(404);

  await page.goto(APP);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await page.screenshot({ path: proofPath("01-app-runs-placeholder.png"), fullPage: true });
});
