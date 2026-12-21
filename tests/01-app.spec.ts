import { expect, test } from "./fixtures";
import { APP, proofPath } from "./helpers";

// This test requests "/" on purpose to prove the root is not a second app
// (a 404). The browser logs that 404 as a console error; it is the point.
test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 404/] });

test("the app runs under /mycallhelper and shows the placeholder My calls screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto(APP);

  await expect(page).toHaveURL(/\/mycallhelper\/?$/);
  await expect(page.getByTestId("top-bar")).toBeVisible();
  await expect(page.getByTestId("top-bar-title")).toHaveText("My Call Helper");
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  await expect(page.getByTestId("helper-line")).toHaveCount(0);

  // The root is not a second app.
  const root = await page.goto("/");
  expect(root?.status()).toBe(404);

  await page.goto(APP);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await page.screenshot({ path: proofPath("01-app-runs-placeholder.png"), fullPage: true });
});
