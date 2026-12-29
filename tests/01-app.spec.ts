import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, waitForHydration } from "./helpers";

test("the root is the front page and My calls lives at /my-calls", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 });
  const res = await page.goto(APP);
  expect(res?.status()).toBe(200);

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("top-bar")).toBeVisible();
  await expect(page.getByTestId("top-bar-title")).toHaveText("My Call Helper");
  // A returning visitor still sees the front page at "/" (no first-visit branch).
  await expect(page).toHaveTitle("Welcome · My Call Helper");
  await expect(page.getByTestId("welcome-try-sample")).toBeVisible();
  await expect(page.getByRole("heading", { name: "My calls" })).toHaveCount(0);
  // V5 only offers the top-bar My calls link when there are saved calls.
  await waitForHydration(page);
  await expect(page.getByTestId("top-bar-my-calls")).toHaveCount(0);

  // The root is the app itself, not a 404 or a redirect.
  const root = await page.request.get("/", { maxRedirects: 0 });
  expect(root.status()).toBe(200);
  expect(root.headers()["location"]).toBeUndefined();

  await page.goto(MY_CALLS);
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(page.getByRole("heading", { level: 1, name: "My calls" })).toBeVisible();
  await expect(page.getByTestId("call-list-empty")).toBeVisible();
  await expect(page.getByTestId("helper-line")).toHaveCount(0);
  await page.screenshot({ path: proofPath("01-app-runs-placeholder.png"), fullPage: true });

  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as any).__myCallHelperDb;
    await db.putCall({ id: "smoke-saved-call", title: "A saved call", startTime: new Date().toISOString(), length: 60,
      about: ["Hello"], notes: [], fullText: "Hello", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, checked: true, hungUp: true });
  });
  await page.goto(APP);
  await expect(page.getByTestId("welcome-try-sample")).toBeVisible();
  await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
  await page.getByTestId("top-bar-my-calls").click();
  await expect(page).toHaveURL(/\/my-calls$/);
  await expect(page.getByText("A saved call", { exact: true })).toBeVisible();
});
