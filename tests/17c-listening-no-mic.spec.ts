import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, proofPath, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW, FAKE_UI_DENY, noPaidCalls } from "./no-paid-calls";

// Slice 07 wave A, offline half (no paid API; see no-paid-calls.ts). Real
// OpenAI flows are in measure/listening.measure.ts. Playwright allows launch
// options only per file, so each media condition has its own file.

test.use({ launchOptions: { args: [FAKE_UI_ALLOW] } }); // no fake device

test("no audio device -> 'I can't find a microphone', Try again", async ({ page }) => {
  await noPaidCalls(page);
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByRole("button", { name: "Start listening" }).click();
  await page.getByRole("button", { name: "Allow the microphone" }).click();
  await expect(page).toHaveURL(/\/problem\?kind=b$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("When something goes wrong");
  await expect(page.getByTestId("problem-b").getByRole("heading", { level: 2 })).toHaveText(
    "I'm sorry — I can't find a microphone.",
  );
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await page.screenshot({ path: proofPath("problem-b.png"), fullPage: true });
});
