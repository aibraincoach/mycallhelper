import { waitForWarningScrollHold } from "./helpers";
import { settledCallPress } from "./listening-script";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { endMic, fakeCounts, installFakeCall, routeFakeCall, waitConnected } from "./73-real-path";

// #392: a microphone that stops while the call is connecting must not be blamed on the internet.
// Try again opens a new microphone, then connects. A live microphone still shows the internet sentence.

async function startHeldConnect(page: import("@playwright/test").Page) {
  let release: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await installFakeCall(page);
  await routeFakeCall(page, () => ({ level: "ok", notes: [] }));
  await page.route("**/api/transcription/start", async (route) => {
    await held;
    await route.fulfill({ status: 502, body: "" });
  });
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
  await page.goto(`${APP}listening`);
  await expect(page.getByTestId("listen-connecting")).toBeVisible({ timeout: 15_000 });
  return () => release?.();
}

test.describe("a microphone that stops while connecting", () => {
  test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 502/] });

  test("the failed card says the microphone stopped, and Try again opens a new one", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const release = await startHeldConnect(page);
    await endMic(page);
    release();
    const failed = page.getByTestId("listen-connect-failed");
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed).toContainText("The microphone stopped");
    await expect(failed).toContainText("Please press Try again to keep listening.");
    await expect(failed).not.toContainText("Check your internet");

    await page.unroute("**/api/transcription/start");
    await settledCallPress(page.getByTestId("connect-try-again"));
    await expect(page.getByTestId("listening-timer")).toBeVisible({ timeout: 15_000 });
    await waitConnected(page);
    expect((await fakeCounts(page)).gum).toBe(2);
    const states = await page.evaluate(() => (window as unknown as { __fake: { tracks: MediaStreamTrack[] } }).__fake.tracks.map((track) => track.readyState));
    expect(states.at(-1)).toBe("live");
    expect(states[0]).toBe("ended");
  });

  test("a live microphone shows the answered server fault", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await installFakeCall(page);
    await routeFakeCall(page, () => ({ level: "ok", notes: [] }));
    await page.route("**/api/transcription/start", (route) => route.fulfill({ status: 502, body: "" }));
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening`);
    const failed = page.getByTestId("listen-connect-failed");
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed).toContainText("Something went wrong on our side. Please try again in a few minutes. If you're on a call now and something feels wrong, please hang up and call back on a number you trust.");
    await expect(failed).not.toContainText("The microphone stopped");
  });

  test("the microphone-stopped card fits a small phone at 200%", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    const release = await startHeldConnect(page);
    await endMic(page);
    release();
    const failed = page.getByTestId("listen-connect-failed");
    await expect(failed).toBeVisible({ timeout: 15_000 });
    await expect(failed).toContainText("The microphone stopped");
    const box = await failed.evaluate((card) => {
      const text = card.querySelector("p");
      const title = card.querySelector("h2");
      const screen = document.querySelector('[data-testid="listening"]') ?? document.body;
      const cardBox = card.getBoundingClientRect();
      const screenBox = screen.getBoundingClientRect();
      return {
        title: title?.textContent ?? "",
        text: text?.textContent ?? "",
        cardBottom: cardBox.bottom,
        screenBottom: screenBox.bottom,
        textClipped: text ? text.scrollHeight > text.clientHeight + 1 : true,
      };
    });
    expect(box.title).toContain("The microphone stopped");
    expect(box.text).toContain("Please press Try again to keep listening.");
    expect(box.textClipped).toBe(false);
    await waitForWarningScrollHold(page);
    await failed.locator("p").scrollIntoViewIfNeeded();
    await expect(failed.locator("p")).toBeInViewport();
    await expect(page.getByTestId("connect-try-again")).toBeInViewport();
  });
});
