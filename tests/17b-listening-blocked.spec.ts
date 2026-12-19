import { expect, test } from "./fixtures";
import { APP, midWordBreaks, proofPath, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW, FAKE_UI_DENY, noPaidCalls } from "./no-paid-calls";

// Slice 07 wave A, offline half (no paid API; see no-paid-calls.ts). Real
// OpenAI flows are in measure/listening.measure.ts. Playwright allows launch
// options only per file, so each media condition has its own file.

test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_DENY] } });

test("Block on the browser prompt -> 'I can't use the microphone', Try again", async ({ page }) => {
  await noPaidCalls(page);
  await page.goto(APP);
  await waitForHydration(page);
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page).toHaveURL(/\/allow-microphone$/);
  await page.getByRole("button", { name: "Allow the microphone" }).click();
  await expect(page).toHaveURL(/\/problem\?kind=a$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("When something goes wrong");
  await expect(page.getByTestId("problem-a").getByRole("heading", { level: 2 })).toHaveText(
    "I can't use the microphone",
  );
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.screenshot({ path: proofPath("problem-a.png"), fullPage: true });
});
