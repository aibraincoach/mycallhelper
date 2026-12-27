import { expect, test } from "./fixtures";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// V4-5 (issue 318): after hanging up the red card fades into the green card with the
// 5-second countdown; the top pill reads "Stopped listening"; a last note line "You hung up."
// is added; the bottom bar shows Stay here (outline) and Open now (olive). Stay here holds the
// summary; Open now or the count reaching 0 opens it.

async function toStop(page: import("@playwright/test").Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
}

/** Record the app's own history navigations so a transient writing=1 address is not missed. */
async function recordNav(page: import("@playwright/test").Page) {
  // Install before Next loads, so the router cannot keep the native pushState.
  await page.addInitScript(() => {
    const w = window as unknown as { __mchNav: string[] };
    try {
      w.__mchNav = JSON.parse(sessionStorage.getItem("__mchNav") || "[]") as string[];
    } catch {
      w.__mchNav = [];
    }
    const rec = () => {
      const url = location.pathname + location.search;
      w.__mchNav.push(url);
      sessionStorage.setItem("__mchNav", JSON.stringify(w.__mchNav));
    };
    const push = history.pushState.bind(history);
    const replace = history.replaceState.bind(history);
    history.pushState = function (...args: Parameters<History["pushState"]>) {
      const result = push(...args);
      rec();
      return result;
    };
    history.replaceState = function (...args: Parameters<History["replaceState"]>) {
      const result = replace(...args);
      rec();
      return result;
    };
  });
}

async function expectWritingPass(page: import("@playwright/test").Page, timeout: number) {
  await expect
    .poll(
      async () => {
        const nav = await page.evaluate(() => {
          const fromWindow = (window as unknown as { __mchNav?: string[] }).__mchNav;
          if (fromWindow?.length) return fromWindow;
          try {
            return JSON.parse(sessionStorage.getItem("__mchNav") || "[]") as string[];
          } catch {
            return [];
          }
        });
        return nav.some((url) => /\/call\?id=.*&writing=1/.test(url));
      },
      { timeout },
    )
    .toBe(true);
  await expect(page).toHaveURL(/\/call\?id=/);
}

test("I hung up: green card, countdown 5 to 0, then the summary opens", async ({ page }) => {
  await recordNav(page);
  await toStop(page);
  const t0 = Date.now();
  await page.getByTestId("i-hung-up").click();
  const card = page.getByTestId("after-card");
  await expect(card).toBeVisible({ timeout: 5_000 });
  await expect(card).toContainText("You hung up. Well done.");
  await expect(card).toContainText("Everything they said is still below.");
  await expect(card).toContainText("Summary opening in 5 seconds");
  await expect(page.getByTestId("listening-pill")).toHaveText("Stopped listening");
  await expect(page.getByTestId("note").last()).toContainText("You hung up.");
  await expect(page.getByTestId("after-stay")).toHaveText("Stay here");
  await expect(page.getByTestId("after-open")).toHaveText("Open now");
  // Countdown ticks: 4 seconds within ~1.5s.
  await expect(card).toContainText("Summary opening in 4 seconds", { timeout: 2_500 });
  // At 0 it opens the summary (sample end: /call?...&writing=1).
  await expectWritingPass(page, 8_000);
  expect(Date.now() - t0, "opened after the countdown, not before").toBeGreaterThanOrEqual(4_500);
});

test("Open now navigates at once", async ({ page }) => {
  await recordNav(page);
  await toStop(page);
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
  const t0 = Date.now();
  await page.getByTestId("after-open").click();
  await expect(page.getByTestId("after-card")).toContainText("Opening your summary…");
  await expectWritingPass(page, 3_000);
  expect(Date.now() - t0).toBeLessThan(2_000);
});

test("Stay here stops the countdown: nothing navigates for 30s; See the summary opens it", async ({ page }) => {
  test.setTimeout(75_000);
  await recordNav(page);
  await toStop(page);
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(700); // past the 600ms double-tap guard on Stay here
  await page.getByTestId("after-stay").click();
  await expect(page.getByTestId("after-card")).toContainText("The summary will wait.");
  await expect(page.getByTestId("after-card")).toContainText("Open it whenever you're ready.");
  await expect(page.getByTestId("after-see")).toHaveText("See the summary");
  await page.waitForTimeout(30_000);
  expect(page.url(), "still on the call screen after 30s").toMatch(/\/listening/);
  await expect(page.getByTestId("after-card")).toBeVisible();
  await page.getByTestId("after-see").click();
  await expectWritingPass(page, 3_000);
});

test("Stop with no warning: the grey card with I've stopped listening and the same countdown", async ({ page }) => {
  await recordNav(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  await page.getByTestId("stop-listening").click();
  const card = page.getByTestId("after-card");
  await expect(card).toBeVisible({ timeout: 5_000 });
  await expect(card).toContainText("I've stopped listening.");
  await expect(card).not.toContainText("Well done");
  await expect(card).toContainText("Everything they said is still below.");
  await expect(page.getByTestId("after-stay")).toBeVisible();
  await expect(page.getByTestId("after-open")).toBeVisible();
  await page.getByTestId("after-open").click();
  await expectWritingPass(page, 3_000);
});

// Proof captures: green after-call card (counting, held), grey after Stop, at 390 and 1440.
for (const vp of [
  { name: "phone", width: 390, height: 844 },
  { name: "laptop", width: 1440, height: 900 },
]) {
  test(`V4-5 proof ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-after-counting.png`) });
    await page.waitForTimeout(700); // past the 600ms double-tap guard on Stay here
    await page.getByTestId("after-stay").click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-after-held.png`) });
  });
  test(`V4-5 proof ${vp.name} grey after Stop`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.getByTestId("stop-listening").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
    await page.waitForTimeout(700);
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-after-grey.png`) });
  });
}

test("V4-5 after card: same warning space (nothing moves), focus on the heading, count pauses while hidden", async ({ page }) => {
  test.setTimeout(60_000);
  await recordNav(page);
  await toStop(page);
  const boxes = () =>
    page.evaluate(() => {
      const r = (s: string) => document.querySelector<HTMLElement>(s)!.getBoundingClientRect();
      const warn = r('[data-testid="warning-space"]');
      const label = r(".v4-said-label");
      const bar = r('[data-testid="listen-bar"]');
      return { warnTop: Math.round(warn.top), warnH: Math.round(warn.height), labelTop: Math.round(label.top), barTop: Math.round(bar.top) };
    });
  // The STOP card can still be growing when it first appears; read "before" only once the boxes hold.
  await expect
    .poll(async () => {
      const a = await boxes();
      await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
      const b = await boxes();
      return JSON.stringify(a) === JSON.stringify(b) ? a.warnH : -1;
    })
    .toBeGreaterThan(0);
  const before = await boxes();
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
  // Nothing moves: the after card fills the same 344px warning space; notes and bar stay.
  const after = await boxes();
  expect(after).toEqual(before);
  // Focus goes to the card heading.
  await expect(page.getByTestId("after-title")).toBeFocused();
  // Screen readers: the count is announced once, not every tick; the visible count is not live.
  const sr = await page.evaluate(() => {
    const statuses = [...document.querySelectorAll('[data-testid="after-card"] [role="status"]')].map((e) => e.textContent?.trim());
    const visible = document.querySelector<HTMLElement>('[data-testid="after-card"] .v4-after-count-text')!;
    return { statuses, visibleLive: visible.getAttribute("role"), visibleAriaLive: visible.getAttribute("aria-live") };
  });
  expect(sr.statuses).toContain("Summary opening in 5 seconds");
  expect(sr.statuses.filter((t) => /^Summary opening/.test(t ?? "")).length).toBe(1);
  expect(sr.visibleLive).toBeNull();
  expect(sr.visibleAriaLive).toBeNull();

  // Hide the page: the countdown pauses. Show it again: it resumes and opens the summary.
  const countText = () => page.locator('[data-testid="after-card"] .v4-after-count-text').innerText();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const frozen = await countText();
  await page.waitForTimeout(2_500);
  expect(await countText(), "countdown paused while hidden").toBe(frozen);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expectWritingPass(page, 9_000);
});

test("Open now tapped at once waits for the save, then opens a saved call", async ({ page }) => {
  await recordNav(page);
  await toStop(page);
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
  await page.getByTestId("after-open").click();
  await expectWritingPass(page, 5_000);
  // The call was saved before navigation: no call-not-found, active session cleared.
  await expect(page.getByText("I'm sorry — I can't find this call.")).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBeNull();
});

test("after-call bar store: resize keeps Stopped listening, no buzz, no stray Stop on short screens", async ({ page }) => {
  await toStop(page);
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
  await page.setViewportSize({ width: 390, height: 600 });
  await page.waitForTimeout(300);
  await expect(page.getByTestId("listening-pill")).toHaveText("Stopped listening");
  await expect(page.getByTestId("buzz-indicator")).toHaveCount(0);
  await expect(page.getByTestId("stop-listening")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await expect(page.getByTestId("listening-pill")).toHaveText("Stopped listening");
});

test("a queued 3s change never lands after the call ends", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  const notes = ["Says he is Kevin from the phone company.", "Says my account will be cut off today."];
  await routeChecks(page, (text) => ({ level: "ok", notes: text.includes("cut off") ? notes : notes.slice(0, 1) }));
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note")).toHaveCount(1);
  // Second note is queued for 3s; the person presses Stop before it lands.
  await say(page, SAMPLE_LINES[1]);
  await page.getByTestId("stop-listening").click();
  await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
  await page.waitForTimeout(3_600);
  await expect(page.getByTestId("note")).toHaveCount(1);
});

for (const vp of [
  { name: "phone", width: 390, height: 844 },
  { name: "laptop", width: 1440, height: 900 },
]) {
  test(`V4-5 proof ${vp.name} HC counting at 5 and 2`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "high" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const line of SAMPLE_LINES.slice(0, 5)) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId("after-card")).toContainText("Summary opening in 5 seconds");
    await page.waitForTimeout(700);
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-100-high-after-5.png`) });
    await expect(page.getByTestId("after-card")).toContainText("Summary opening in 2 seconds", { timeout: 5_000 });
    await page.waitForTimeout(150);
    await page.screenshot({ path: proofPath(`318-v4-layout/${vp.name}-100-high-after-2.png`) });
  });
}


// N11 (double tap on I hung up): the second tap lands where Stay here appears; the 600ms
// guard ignores it so the summary still opens on the countdown. A real pointer double tap.
test("double tap on I hung up (40ms apart): not held, navigates to the summary within 7s", async ({ page }) => {
  await toStop(page);
  const visited: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) visited.push(frame.url());
  });
  const box = (await page.getByTestId("i-hung-up").boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.click(x, y);
  await page.waitForTimeout(40);
  await page.mouse.click(x, y);
  await expect(page.getByTestId("after-card")).toBeVisible({ timeout: 5_000 });
  await expect(page.getByTestId("after-held")).toHaveCount(0);
  // The writing URL may be replaced by the saved-call URL between polls.
  await expect.poll(() => visited.some((url) => /\/call\?id=.*&writing=1/.test(url)), { timeout: 7_000 }).toBe(true);
});
