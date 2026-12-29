import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { endMic, hear, installFakeCall, openRealListening, routeFakeCall, setHidden } from "./73-real-path";

// Item 9 (board Missing-D): screenshots + the board's rule for the problem states:
// white card, 2px ink edge (3px in high contrast), never red/green/amber; one olive Try again.
test.use({ allowedConsoleErrors: [/ERR_FAILED|Failed to load resource/] });

const VPS = [
  { name: "phone", width: 390, height: 844 },
  { name: "laptop", width: 1440, height: 900 },
];

async function cardStyle(page: Page, testId: string) {
  return page.getByTestId(testId).evaluate((el: HTMLElement) => {
    const cs = getComputedStyle(el);
    return { bg: cs.backgroundColor, edgeW: cs.borderTopWidth, edgeColor: cs.borderTopColor };
  });
}

function expectWhite2px(style: { bg: string; edgeW: string; edgeColor: string }, ink = "rgb(26, 26, 23)") {
  expect(style.bg, "white card").toBe("rgb(255, 255, 255)");
  expect(style.edgeW, "2px ink edge").toBe("2px");
  expect(style.edgeColor, "ink edge colour").toBe(ink);
}

for (const vp of VPS) {
  test(`item 9 ${vp.name}: /problem kinds a, b, e — white card, 2px edge, Try again below, Go to My calls`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    for (const kind of ["a", "b", "e"] as const) {
      await page.goto(`${APP}problem?kind=${kind}`);
      const card = page.getByTestId(`problem-${kind}`);
      await expect(card).toBeVisible({ timeout: 10_000 });
      expectWhite2px(await cardStyle(page, `problem-${kind}`), "rgb(19, 20, 15)");
      const cb = (await card.boundingBox())!;
      // Kind e (browser can't listen) has no retry; the others show one olive Try again below
      // the card, full width.
      const tryAgain = page.getByTestId("problem-try-again");
      let below = cb.y + cb.height;
      if (kind !== "e") {
        await expect(tryAgain).toBeVisible();
        const tb = (await tryAgain.boundingBox())!;
        expect(tb.y, "Try again sits below the card").toBeGreaterThanOrEqual(cb.y + cb.height - 0.5);
        expect(Math.abs(tb.width - cb.width), "Try again is full width").toBeLessThanOrEqual(1.5);
        expect(await tryAgain.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(70, 82, 26)");
        below = tb.y + tb.height;
      } else {
        await expect(tryAgain).toHaveCount(0);
      }
      const link = page.getByTestId("problem-go-to-my-calls");
      await expect(link).toBeVisible();
      await expect(link).toHaveText("Go to My calls");
      const lb = (await link.boundingBox())!;
      expect(lb.y, "Go to My calls sits under the card / Try again").toBeGreaterThanOrEqual(below - 0.5);
      await page.screenshot({ path: proofPath(`item9/${vp.name}-problem-${kind}.png`) });
    }
  });

  test(`item 9 ${vp.name}: 11 connecting and 12 couldn't start`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    // 11 connecting: the SDP offer is held.
    await installFakeCall(page);
    await routeFakeCall(page, sampleReply);
    await page.route("https://api.openai.com/v1/realtime/calls", async (route) => {
      await new Promise<void>(() => {});
      await route.fulfill({ status: 200, contentType: "application/sdp", body: "v=0 fake" }).catch(() => {});
    });
    await page.goto(`${APP}my-calls`);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening`);
    await expect(page.getByTestId("listen-connecting")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: proofPath(`item9/${vp.name}-connecting.png`) });
    // 12 couldn't start: the SDP exchange fails.
    await page.unroute("https://api.openai.com/v1/realtime/calls");
    await page.route("https://api.openai.com/v1/realtime/calls", (route) => route.abort());
    await page.goto(`${APP}my-calls`);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening`);
    const failed = page.getByTestId("listen-connect-failed");
    await expect(failed).toBeVisible({ timeout: 15_000 });
    const st = await failed.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, edgeW: cs.borderTopWidth, edgeColor: cs.borderTopColor };
    });
    expectWhite2px(st);
    await page.screenshot({ path: proofPath(`item9/${vp.name}-couldnt-start.png`) });
  });

  test(`item 9 ${vp.name}: 13 can't hear (quiet card), 14f mic stopped, 15 stopped listening`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    // 13 quiet card (scripted hearing state).
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"));
    await expect(page.getByTestId("status-quiet")).toBeVisible({ timeout: 5_000 });
    expectWhite2px(await cardStyle(page, "status-quiet"));
    await page.screenshot({ path: proofPath(`item9/${vp.name}-quiet.png`) });

    // 15 stopped listening (45 minutes).
    await page.goto(APP);
    await page.clock.install();
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note")).toHaveCount(1);
    await page.clock.fastForward(45 * 60 * 1000);
    const stopped = page.getByTestId("session-stopped");
    await expect(stopped).toBeVisible({ timeout: 5_000 });
    expectWhite2px(await cardStyle(page, "session-stopped"));
    await expect(stopped).toContainText("If you're not sure about this call, please hang up and call back on a number you trust.");
    const trust = await stopped.locator(".problem-trust").evaluate((el) => getComputedStyle(el).fontSize);
    const main = await stopped.locator(".problem-text").evaluate((el) => getComputedStyle(el).fontSize);
    expect(parseFloat(trust), "the trust line is smaller").toBeLessThan(parseFloat(main));
    const spans = await stopped.evaluate((el) => {
      const b = el.querySelector<HTMLElement>('[data-testid="start-again"]')!;
      const cs = getComputedStyle(el);
      const inner = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return { inner, btn: b.getBoundingClientRect().width };
    });
    expect(Math.abs(spans.btn - spans.inner), "Start again spans the card").toBeLessThanOrEqual(1.5);
    await page.screenshot({ path: proofPath(`item9/${vp.name}-stopped.png`) });

    // 14f mic stopped (real path: the phone cuts the track).
    await page.goto(APP);
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await installFakeCall(page);
    await routeFakeCall(page, (text) => sampleReply(text));
    await openRealListening(page);
    await hear(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("listening")).toHaveAttribute("data-level", "ok");
    await expect.poll(() => page.evaluate(() => document.querySelectorAll('[data-testid="note"]').length), { timeout: 10_000 }).toBe(1);
    await setHidden(page, true);
    await endMic(page);
    await setHidden(page, false);
    const f = page.getByTestId("problem-f");
    await expect(f).toBeVisible({ timeout: 10_000 });
    expectWhite2px(await cardStyle(page, "problem-f"));
    await page.screenshot({ path: proofPath(`item9/${vp.name}-mic-stopped.png`) });
  });
}
