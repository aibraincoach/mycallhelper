import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, proofPath, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW, FAKE_UI_DENY, noPaidCalls } from "./no-paid-calls";

// Slice 07 wave A, offline half (no paid API; see no-paid-calls.ts). Real
// OpenAI flows are in measure/listening.measure.ts. Playwright allows launch
// options only per file, so each media condition has its own file.

test.use({ launchOptions: { args: [FAKE_DEVICE, FAKE_UI_DENY] } });

test("Block on the browser prompt -> blocked state on the microphone step with Try again", async ({ page }) => {
  await noPaidCalls(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByRole("button", { name: "Start listening" }).click();
  await expect(page).toHaveURL(/\/allow-microphone$/);
  await page.getByRole("button", { name: "Allow the microphone" }).click();
  // Designer 18:51Z: a denied prompt stays on the step and explains how to unblock it.
  await expect(page).toHaveURL(/\/allow-microphone$/);
  await expect(page.getByTestId("allow-blocked")).toHaveText(
    "The microphone is blocked. Please press the icon next to the web address, turn the microphone on, then press Try again.",
  );
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.screenshot({ path: proofPath("allow-microphone-blocked.png"), fullPage: true });
});
