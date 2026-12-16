import { expect, test } from "./fixtures";
import { APP, midWordBreaks, proofPath, waitForHydration } from "./helpers";
import { FAKE_DEVICE, FAKE_UI_ALLOW, FAKE_UI_DENY, noPaidCalls } from "./no-paid-calls";

// Slice 07 wave A, offline half (no paid API; see no-paid-calls.ts). Real
// OpenAI flows are in measure/listening.measure.ts. Playwright allows launch
// options only per file, so each media condition has its own file.

test.describe("start card (packet §4.2)", () => {
  test("My calls shows the start card, verbatim", async ({ page }) => {
    await noPaidCalls(page);
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(APP);
    await waitForHydration(page);
    const card = page.getByTestId("start-card");
    await expect(card.getByRole("heading", { level: 2 })).toHaveText("On a phone call?");
    await expect(card.locator("p")).toHaveText(
      "Turn on your phone's speaker, put it next to this screen, then press Start listening.",
    );
    await expect(card.getByRole("button")).toHaveText(["Start listening"]);
    await page.screenshot({ path: proofPath("after-my-calls-start-card.png"), fullPage: true });
  });
});

test.describe("§4.8 e: a browser that can't listen", () => {
  test("no RTCPeerConnection -> 'This browser can't listen', no button", async ({ page }) => {
    await noPaidCalls(page);
    await page.addInitScript(() => {
      // @ts-expect-error — simulate a browser without WebRTC
      delete window.RTCPeerConnection;
    });
    await page.goto(APP);
    await waitForHydration(page);
    await page.getByRole("button", { name: "Start listening" }).click();
    await expect(page).toHaveURL(/\/problem\?kind=e$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("When something goes wrong");
    await expect(page.getByTestId("problem-e").getByRole("heading", { level: 2 })).toHaveText(
      "This browser can't listen",
    );
    await expect(page.getByText("Please open this page in Chrome, Edge or Safari.")).toBeVisible();
    await expect(page.locator("main button")).toHaveCount(0);
    await page.screenshot({ path: proofPath("problem-e.png"), fullPage: true });
  });
});
