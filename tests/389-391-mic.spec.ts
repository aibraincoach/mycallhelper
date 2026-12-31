import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { fakeCounts, installFakeCall, openRealListening, routeFakeCall, waitConnected } from "./73-real-path";

// A failed start must not leave the microphone on: a full save at the start (#391),
// and Start again when the new session cannot connect (#389).

const MIN = 60_000;

async function trackStates(page: import("@playwright/test").Page) {
  return page.evaluate(() => (window as unknown as { __fake: { tracks: MediaStreamTrack[]; gum: number } }).__fake.tracks.map((t) => t.readyState));
}

/** Hold the next getUserMedia calls until the test releases them. */
async function holdGetUserMedia(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    const media = navigator.mediaDevices;
    const orig = media.getUserMedia.bind(media);
    const pending: Array<() => void> = [];
    const hold = {
      pending: 0,
      release() {
        const waiting = pending.splice(0);
        hold.pending = 0;
        for (const resume of waiting) resume();
      },
    };
    (window as unknown as { __gumHold: typeof hold }).__gumHold = hold;
    media.getUserMedia = (constraints) =>
      new Promise((resolve, reject) => {
        hold.pending += 1;
        pending.push(() => {
          void orig(constraints).then(resolve, reject);
        });
      });
  });
}

async function heldGum(page: import("@playwright/test").Page) {
  return page.evaluate(() => (window as unknown as { __gumHold: { pending: number } }).__gumHold.pending);
}

async function releaseGum(page: import("@playwright/test").Page) {
  await page.evaluate(() => (window as unknown as { __gumHold: { release(): void } }).__gumHold.release());
}

/** Reach problem-d after the signed Start again action has settled, with the microphone already closed. */
async function reachFailedStartAgain(page: import("@playwright/test").Page) {
  await page.clock.fastForward(45 * MIN);
  await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 10_000 });
  await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
  await page.clock.fastForward(650);
  await page.getByTestId("start-again").click();
  await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 15_000 });
  await page.unroute("**/api/transcription/secret");
}

test.describe("a failed start turns the microphone off", () => {
  test.use({ allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 502/] });

  test("the first save fails: the problem page shows and the microphone is closed", async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await installFakeCall(page);
    await routeFakeCall(page, () => ({ level: "ok", notes: [] }));
    await page.addInitScript(() => {
      const orig = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function put(...args: unknown[]) {
        if (this.name === "calls" && sessionStorage.getItem("__failPut") === "1") throw new DOMException("full", "QuotaExceededError");
        return (orig as (...a: unknown[]) => IDBRequest).apply(this, args);
      };
    });
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => {
      sessionStorage.setItem("__failPut", "1");
      sessionStorage.setItem("mch.startIntent", String(Date.now()));
    });
    await page.goto(`${APP}listening`);
    await expect(page).toHaveURL(/\/problem\?kind=d/, { timeout: 15_000 });
    await expect(page.getByTestId("problem-page")).toBeVisible();
    await expect(page.getByTestId("problem-try-again")).toBeVisible();
    await expect(page.getByTestId("listening")).toHaveCount(0);
    expect(await fakeCounts(page)).toMatchObject({ gum: 1, pcs: 0 });
    expect(await trackStates(page)).toEqual(["ended"]);

    await page.evaluate(() => sessionStorage.removeItem("__failPut"));
    await page.getByTestId("problem-try-again").click();
    await page.getByTestId("listening-pill").waitFor();
    await waitConnected(page);
    const states = await trackStates(page);
    expect(states.at(-1)).toBe("live");
    expect(states.slice(0, -1).every((s) => s === "ended")).toBe(true);
  });

  test("Start again fails: the new microphone is closed, and Try again can open it", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, () => ({ level: "ok", notes: ["Says he is Kevin."] }));
    await openRealListening(page);
    expect((await trackStates(page)).at(-1)).toBe("live");

    await page.clock.fastForward(45 * MIN);
    await expect(page.getByTestId("session-stopped")).toBeVisible({ timeout: 10_000 });
    expect((await trackStates(page)).every((s) => s === "ended")).toBe(true);

    await page.route("**/api/transcription/secret", (route) => route.fulfill({ status: 502, body: "" }));
    await page.clock.fastForward(650);
    await page.getByTestId("start-again").click();
    await expect(page.getByTestId("problem-d")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("start-again")).toHaveCount(0);
    const afterFail = await trackStates(page);
    expect(afterFail.length).toBeGreaterThanOrEqual(2);
    expect(afterFail.every((s) => s === "ended")).toBe(true);

    await page.unroute("**/api/transcription/secret");
    await page.clock.fastForward(650);
    await page.getByTestId("listening-try-again").click();
    await expect(page.getByTestId("problem-d")).toHaveCount(0, { timeout: 15_000 });
    await waitConnected(page, 2);
    expect((await trackStates(page)).at(-1)).toBe("live");
  });

  test("Try again while the microphone opens: Go back ends the track and leaves the URL", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.context().grantPermissions(["microphone"]);
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, () => ({ level: "ok", notes: ["Says he is Kevin."] }));
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByRole("button", { name: "Start listening" }).click();
    await page.getByTestId("listening-pill").waitFor();
    await waitConnected(page);
    await reachFailedStartAgain(page);

    await holdGetUserMedia(page);
    await page.clock.fastForward(650);
    await page.getByTestId("listening-try-again").click();
    await expect.poll(() => heldGum(page)).toBe(1);
    await page.goBack();
    await expect(page).toHaveURL(/\/my-calls/);
    const left = page.url();
    await releaseGum(page);
    await expect.poll(async () => (await trackStates(page)).at(-1)).toBe("ended");
    expect(page.url()).toBe(left);
    expect((await trackStates(page)).every((state) => state === "ended")).toBe(true);
  });

  test("a second Try again after the time limit leaves exactly one live track", async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await installFakeCall(page);
    await routeFakeCall(page, () => ({ level: "ok", notes: ["Says he is Kevin."] }));
    await openRealListening(page);
    await reachFailedStartAgain(page);

    await holdGetUserMedia(page);
    await page.clock.fastForward(650);
    await page.getByTestId("listening-try-again").click();
    await expect.poll(() => heldGum(page)).toBe(1);
    await page.clock.fastForward(25_000);
    await expect(page.getByTestId("listening-try-again")).toBeEnabled();
    await page.clock.fastForward(650);
    await page.getByTestId("listening-try-again").click();
    await expect.poll(() => heldGum(page)).toBe(2);
    await releaseGum(page);
    await expect.poll(async () => (await trackStates(page)).filter((state) => state === "live").length).toBe(1);
    expect((await trackStates(page)).filter((state) => state === "live")).toHaveLength(1);
  });

  test("a reload whose stored call cannot be read goes to One more step", async ({ page }) => {
    test.setTimeout(60_000);
    await installFakeCall(page);
    await routeFakeCall(page, () => ({ level: "ok", notes: [] }));
    await page.addInitScript(() => {
      const orig = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function get(...args: unknown[]) {
        if (this.name === "calls" && sessionStorage.getItem("__failGet") === "1") throw new DOMException("blocked", "InvalidStateError");
        return (orig as (...a: unknown[]) => IDBRequest).apply(this, args);
      };
    });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await openRealListening(page);
    await page.evaluate(() => sessionStorage.setItem("__failGet", "1"));
    await page.reload();
    await expect(page).toHaveURL(/\/allow-microphone/, { timeout: 15_000 });
    await expect(page.getByTestId("listening")).toHaveCount(0);
  });
});
