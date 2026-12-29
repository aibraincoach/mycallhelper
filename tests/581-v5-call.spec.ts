import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { hear, installFakeCall, openRealListening, routeFakeCall, waitConnected } from "./73-real-path";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, sayPartial } from "./listening-script";

test.use({ allowedConsoleErrors: [/Failed to load resource.*503|status of 503/] });
const before = process.env.MCH_V5_BEFORE === "1";
const sizes = [{ width: 390, height: 844, step: 0 }, { width: 1366, height: 768, step: 0 }, { width: 320, height: 568, step: 4 }] as const;

for (const { width, height, step } of sizes) {
  test(`V5 call states ${width}x${height} at ${100 + step * 25}%`, async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH, reminder: true });
    const capture = async (state: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: testInfo.outputPath(`${state}-${width}x${height}-${100 + step * 25}.png`), animations: "disabled" });
      if (before) return;
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.getByTestId("listening")).toHaveAttribute("data-v5-screen", "");
      const buttons = await page.locator('[data-v5-button]:visible').evaluateAll(nodes => nodes.map(node => {
        const css = getComputedStyle(node);
        const box = node.getBoundingClientRect();
        return { width: box.width, height: box.height, radius: css.borderRadius, font: css.fontFamily, inStop: !!node.closest('[data-testid="status-stop"]') };
      }));
      expect(buttons.length).toBeLessThanOrEqual(2);
      for (const button of buttons) {
        expect(button.height).toBeGreaterThanOrEqual(56);
        expect(button.width).toBeCloseTo(width < 600 ? width - (width < 360 && step >= 3 ? 16 : 40) - (button.inStop ? 24 : 0) : 280, 0);
        expect(button.radius).toBe("12px");
        expect(button.font).toMatch(/^"?Atkinson Hyperlegible Next/);
      }
    };
    await expect(page.getByTestId("recording-reminder")).toBeVisible();
    await capture("say-this");
    await page.waitForTimeout(650);
    await page.getByTestId("said-it").click();
    if (!before) { await expect(page.getByTestId("tip-card")).toContainText("Checking…"); await capture("checking"); }
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("note").last()).toBeVisible();
    await sayPartial(page, "There is a problem with your account");
    await expect(page.getByTestId("tip-card")).toBeVisible();
    if (!before) await expect(page.getByTestId("tip-card")).toContainText("No warning signs yet");
    await capture("calm");
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await capture("careful");
    await say(page, SAMPLE_LINES[4]);
    const stop = page.getByTestId("status-stop");
    await expect(stop).toBeVisible();
    await expect(page.getByTestId("i-hung-up")).toBeVisible();
    await capture("stop");
    if (!before) {
      await expect(stop).toHaveCSS("background-color", "rgb(180, 35, 24)");
      await expect(page.getByTestId("i-hung-up")).toHaveCSS("background-color", "rgb(180, 35, 24)");
      await expect(page.getByTestId("note").last()).toHaveAttribute("data-newest", "true");
      if (width < 600) {
        await expect(page.getByTestId("live-strip")).toHaveCount(0);
        const hangup = await page.getByTestId("i-hung-up").boundingBox();
        const call = await page.getByTestId("stop-call").boundingBox();
        if (step !== 4) expect(hangup!.y).toBeGreaterThan(call!.y);
        if (step === 4) {
          await expect(page.getByTestId("listening-pill")).toContainText("Listening");
          await expect(page.getByTestId("listening-pill").locator("img")).toHaveCount(0);
          await expect(stop.getByTestId("stop-call")).toBeVisible();
          const body = page.locator("[data-listening-body]");
          const cue = page.getByTestId("more-below");
          // A press that began at the end slot must not become a scroll press.
          const before = await body.evaluate(element => element.scrollTop);
          const crossed = await page.evaluate(() => {
            document.querySelector('[data-testid="i-hung-up"]')!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
            return !document.querySelector('[data-testid="more-below"]')!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
          });
          expect(crossed).toBe(true);
          expect(await body.evaluate(element => element.scrollTop)).toBe(before);
          await cue.click();
          await expect.poll(() => body.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
          await page.getByTestId("false-alarm").scrollIntoViewIfNeeded();
          expect(await page.getByTestId("false-alarm").evaluate(element => {
            const rect = element.getBoundingClientRect();
            return element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          })).toBe(true);
          expect(await page.getByTestId("i-hung-up").boundingBox()).toEqual(hangup);
        }
      } else {
        await expect(page.getByTestId("live-strip")).toBeVisible();
        const notes = await page.getByTestId("notes").boundingBox();
        const status = await stop.boundingBox();
        expect(notes!.x).toBeGreaterThanOrEqual(status!.x + status!.width + 39);
      }
    }
  });
}


for (const { width, height, step } of sizes) {
  test(`V5 connection states ${width}x${height} at ${100 + step * 25}%`, async ({ page }, testInfo) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await installFakeCall(page);
    await routeFakeCall(page, sampleReply);
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    let offers = 0;
    await page.route("https://api.openai.com/v1/realtime/calls", async route => {
      if (++offers === 1) { await hold; await route.fulfill({ status: 503, body: "" }); }
      else await route.fallback();
    });
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
    await page.goto(`${APP}listening`);
    await expect(page.getByTestId("listen-connecting")).toBeVisible();
    if (!before) {
      await expect(page.getByTestId("top-bar").getByTestId("connecting-bar-label")).toHaveText("Connecting…");
      await expect(page.getByTestId("top-bar").getByTestId("listening-timer")).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (step === 4) {
        await expect(page.getByTestId("top-bar")).toHaveAttribute("data-status-wrap", "true");
        await expect(page.getByTestId("connecting-bar-label")).toHaveCSS("font-size", "40px");
      }
    }
    if (!before && width >= 1024) {
      const cancel = page.getByTestId("cancel-connecting");
      await expect(cancel).toBeFocused();
      const room = await cancel.evaluate(button => button.getBoundingClientRect().left - button.closest(".v5-listening")!.getBoundingClientRect().left);
      expect(room).toBeGreaterThanOrEqual(5);
    }
    await page.screenshot({ path: testInfo.outputPath(`connecting-${width}x${height}-${100 + step * 25}.png`), animations: "disabled" });
    release();
    await expect(page.getByTestId("listen-connect-failed")).toBeVisible();
    if (!before) {
      await expect(page.getByTestId("top-bar").getByTestId("listening-status")).toHaveText("Not listening");
      await expect(page.getByTestId("top-bar").getByTestId("listening-timer")).toHaveCount(0);
    }
    if (!before && width >= 1024) {
      const retry = page.getByTestId("connect-try-again");
      await expect(retry).toBeFocused();
      const room = await retry.evaluate(button => button.getBoundingClientRect().left - button.closest(".v5-listening")!.getBoundingClientRect().left);
      expect(room).toBeGreaterThanOrEqual(5);
    }
    await page.screenshot({ path: testInfo.outputPath(`connect-failed-${width}x${height}-${100 + step * 25}.png`), animations: "disabled" });
    await page.waitForTimeout(650);
    await page.getByTestId("connect-try-again").click();
    await waitConnected(page, 2);
    await expect(page.getByTestId("recording-reminder")).toBeVisible();
    await expect(page.getByTestId("listening-pill")).toBeVisible();
  });
}

test("V5 same-call recovery and reading help keep the warning visible", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  const quiet = page.getByTestId("status-quiet");
  await expect(quiet).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("cant-hear-390x844-100.png"), animations: "disabled" });
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("quiet-more-help")).toBeFocused();
  await page.evaluate(() => window.__myCallHelperScript!.hearing("hearing"));
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  const careful = page.getByTestId("status-careful");
  await expect(careful).toBeVisible();
  const original = await careful.innerText();
  const position = await careful.boundingBox();
  await page.evaluate(() => window.__myCallHelperScript!.problem("c"));
  const row = page.getByTestId("not-hearing");
  await expect(row).toBeVisible();
  expect(await careful.innerText()).toBe(original);
  if (!before) expect(await careful.boundingBox()).toEqual(position);
  if (!before) {
    await expect(row.locator("[data-mark-bang]")).toBeVisible();
    const retry = await row.getByTestId("not-hearing-try-again").boundingBox();
    const help = await row.getByTestId("not-hearing-help").boundingBox();
    const label = await row.locator("strong").boundingBox();
    expect(retry!.y).toBeGreaterThan(label!.y);
    expect(retry!.y).toBeCloseTo(help!.y, 0);
  }
  await page.screenshot({ path: testInfo.outputPath("warning-recovery-390x844-100.png"), animations: "disabled" });
  await page.getByTestId("not-hearing-try-again").click();
  await expect(row).toHaveCount(0);
  await expect(careful).toBeVisible();
  if (before) return;
  await page.evaluate(() => window.__myCallHelperScript!.problem("c"));
  await expect(row).toBeVisible();
  await expect(page.getByTestId("listening-status")).toHaveText("Not listening");
  await expect(page.getByTestId("listening-timer")).toHaveCount(0);
  await page.getByTestId("not-hearing-help").click();
  await expect(sheet.getByTestId("help-try-again")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("warning-help-390x844-100.png"), animations: "disabled" });
  await sheet.getByTestId("help-try-again").click();
  await expect(row).toHaveCount(0);
  await expect(sheet).toHaveCount(0);
  expect(await careful.innerText()).toBe(original);
  expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBe(id);
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await expect(row).toBeVisible();
  await expect(row.getByTestId("not-hearing-try-again")).toHaveCount(0);
  await row.getByTestId("not-hearing-help").click();
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId("help-try-again")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.__myCallHelperScript!.hearing("hearing"));
  await expect(row).toHaveCount(0);
  expect(await careful.innerText()).toBe(original);
});

test("V5 late STOP remains visible after the last check, with the saved-call link", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/check", async route => {
    if (String(route.request().postDataJSON()?.text).includes("Read me the code")) await hold;
    await route.fallback();
  });
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").last()).toBeVisible();
  await say(page, SAMPLE_LINES[4]);
  await page.getByTestId("stop-listening").click();
  await expect(page.getByTestId("after-card")).toBeVisible();
  await expect(page.getByTestId("after-open")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("after-waiting-390x844-100.png"), animations: "disabled" });
  release();
  const stop = page.getByTestId("status-stop");
  await expect(stop).toBeVisible();
  await expect(stop).toContainText("Don't call them back.");
  await expect(page.getByTestId("stop-quote")).toContainText("Read me the code we just texted you");
  await expect(page.getByTestId("i-hung-up")).toHaveCount(0);
  await expect(page.getByTestId("after-see")).toHaveText("See the summary");
  await page.screenshot({ path: testInfo.outputPath("late-stop-390x844-100.png"), animations: "disabled" });
  await page.waitForTimeout(650);
  await page.getByTestId("after-see").click();
  await expect(page).toHaveURL(/\/call\?id=/);
});


for (const size of [{width:390,height:844},{width:844,height:390}]) for (const reminder of [false, true]) test(`V5 first check timeout reaches top bar in ${reminder ? "Say this first" : "calm"} at ${size.width}`, async ({ page }, testInfo) => {
  await page.setViewportSize(size);
  await page.clock.install();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await routeChecks(page, sampleReply);
  let requestSeen = false;
  await page.route("**/api/check", async route => { requestSeen = true; await hold; await route.fallback(); });
  await openScripted(page, { helper: SARAH, reminder });
  const card = page.getByTestId(reminder ? "recording-reminder" : "tip-card");
  await expect(card).toBeVisible();
  if (!reminder) await expect(card).toContainText("Checking…");
  await say(page, SAMPLE_LINES[0]);
  await expect.poll(() => requestSeen).toBe(true);
  // Keep the 25-second transport failure from satisfying the independent
  // 20-second first-check warning. Both timers otherwise run while assertions retry.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
  await page.clock.fastForward(20_000);
  if (!reminder) {
    await expect(card).toContainText("Not checking");
    await expect(card).not.toContainText("No warning signs");
  }
  const header = page.getByTestId("top-bar");
  await expect(header.getByTestId("listening-status")).toHaveText("Not checking", { timeout: 2000 });
  await expect(page.getByTestId("problem-d")).toHaveCount(0);
  await expect(header.getByTestId("listening-problem-status")).toHaveText("Not checking");
  await expect(header.locator(".v4-mark-bang")).toBeVisible();
  await expect(header.getByTestId("listening-timer")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath(`not-checking-${reminder ? "reminder-" : ""}${size.width}x${size.height}-100.png`), animations: "disabled" });
  release();
  await page.clock.resume();
  await expect(header.getByTestId("listening-problem-status")).toHaveText("Listening");
  await expect(header.getByTestId("listening-timer")).toBeVisible();
  if (!reminder) await expect(card).toContainText("No warning signs yet");
});

test("V5 restored warning remains while reconnecting, with no running timer", async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await installFakeCall(page);
  await routeFakeCall(page, sampleReply);
  await openRealListening(page);
  await page.waitForTimeout(650);
    await page.getByTestId("said-it").click();
  await hear(page, SAMPLE_LINES[0]);
  await hear(page, SAMPLE_LINES[4]);
  const stop = page.getByTestId("status-stop");
  await expect(stop).toBeVisible();
  const id = await page.evaluate(() => sessionStorage.getItem("mch.activeCall"));
  await expect.poll(() => page.evaluate(async id => (await (window as unknown as { __myCallHelperDb: { getCall(id: string | null): Promise<{ verdict?: string } | undefined> } }).__myCallHelperDb.getCall(id))?.verdict, id)).toBe("stop");
  const reason = await page.getByTestId("stop-why").innerText();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route("https://api.openai.com/v1/realtime/calls", async route => { await hold; await route.fallback(); });
  await page.reload();
  await expect(stop).toBeVisible();
  await expect(page.getByTestId("stop-why")).toHaveText(reason);
  const header = page.getByTestId("top-bar");
  await expect(header.getByTestId("listening-status")).toHaveText("Reconnecting…");
  await expect(stop.getByRole("heading")).toBeFocused();
  await expect(stop.getByRole("heading")).toHaveCSS("outline-style", "none");
  await expect(stop.getByRole("heading")).toHaveCSS("box-shadow", "none");
  await expect(header.getByTestId("listening-timer")).toHaveCount(0);
  await expect(header).toHaveAttribute("data-status-wrap", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath("reconnecting-stop-320x568-200.png"), animations: "disabled" });
  release();
  await expect(page.getByTestId("listening-pill")).toBeVisible();
  await expect(stop).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("mch.activeCall"))).toBe(id);
});


test("V5 STOP keeps the reason, but never shows an invented caller quote", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const madeUp = "The caller said a purple elephant was outside";
  const reason = "They asked for a password.";
  let posted: unknown;
  await routeChecks(page, () => ({ level: "stop", notes: [reason], reasons: [{ quote: madeUp, why: reason }], highlight: 0 }));
  await page.route("**/api/helper-email", async route => {
    posted = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "test" }) });
  });
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  const stop = page.getByTestId("status-stop");
  await expect(stop).toBeVisible();
  await expect(stop).toContainText(reason);
  await expect(page.getByTestId("stop-quote")).toHaveCount(0);
  await expect.poll(() => posted !== undefined).toBe(true);
  expect(JSON.stringify(posted)).not.toContain(madeUp);
});

for (const helper of [SARAH, null]) {
  test(`V5 short STOP shows the whole instruction at 200% ${helper ? "with" : "without"} a helper`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[4]);
    const stop = page.getByTestId("status-stop");
    const line = stop.locator(".stop-line");
    await expect(line).toHaveText("Hang up now.");
    const body = page.locator("[data-listening-body]");
    await expect.poll(() => line.evaluate(el => {
      const rect = el.getBoundingClientRect();
      const viewport = el.closest("[data-listening-body]")!.getBoundingClientRect();
      return Math.min(rect.top - viewport.top, viewport.bottom - rect.bottom);
    })).toBeGreaterThanOrEqual(0);
    expect(await body.evaluate(el => el.scrollTop)).toBe(0);
    await expect(page.getByTestId("listen-bar").locator("[data-v5-button]")).toHaveCount(1);
    await expect(page.getByTestId("listen-bar").getByTestId("i-hung-up")).toBeVisible();
    await expect(stop.getByTestId("stop-call")).toHaveCount(helper ? 1 : 0);
    await page.screenshot({ path: testInfo.outputPath(`short-stop-${helper ? "helper" : "no-helper"}-320x568-200.png`), animations: "disabled" });
  });
}
