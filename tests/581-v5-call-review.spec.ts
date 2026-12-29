import { expect, test } from "./fixtures";
import { SUPERSEDE_AFTER_MS } from "../lib/listening/check-client";
import { seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

test.use({ allowedConsoleErrors: [/503|Failed to load resource/] });

test("V5 Help traps Shift+Tab and returns focus after sound comes back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { reminder: true });
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet.getByRole("heading")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(sheet.getByRole("button", { name: "Back to the call" })).toBeFocused();
  await page.evaluate(() => window.__myCallHelperScript!.hearing("hearing"));
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId("recording-reminder").getByRole("heading")).toBeFocused();
});

test("V5 Help closes onto new warning heading, even when quiet continues", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page);
  await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
  await page.getByTestId("quiet-more-help").click();
  const sheet = page.getByRole("dialog", { name: "If I can't hear the call" });
  await expect(sheet).toBeVisible();
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful").getByRole("heading")).toBeFocused();
  await expect(sheet).toHaveCount(0);
});

for (const warning of ["careful"] as const) {
  test(`V5 check-only outage under ${warning}, retry check and announce recovery`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let failing = false;
    let checks = 0;
    await routeChecks(page, text => {
      const reply = sampleReply(text);
      // STOP without heard proof can still request the exact quote.
      return String(warning) === "stop" && reply.level === "stop" ? { ...reply, reasons: reply.reasons?.map(r => ({ ...r, quote: "" })) } : reply;
    });
    await page.route("**/api/check", async route => {
      checks++;
      if (failing) await route.fulfill({ status: 503, body: '{"ok":false,"error":"unavailable"}' });
      else await route.fallback();
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    const card = page.getByTestId(`status-${warning}`);
    await expect(card).toBeVisible();
    const words = await card.innerText();
    failing = true;
    await say(page, "Please tell me what my account number is.");
    await expect(page.getByTestId("listening-status")).toHaveText("Not checking", { timeout: 15_000 });
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Not checking");
    await expect(page.getByTestId("listening-timer")).toHaveCount(0);
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", "d");
    const row = page.getByTestId("not-checking-row");
    await expect(row).toContainText("I've stopped checking for warning signs");
    await expect(row).toContainText("I can still hear the call, but I can't warn you right now. Please be careful.");
    expect(await card.innerText()).toBe(words);
    const previous = checks;
    failing = false;
    await page.getByTestId("not-checking-try-again").click();
    await expect.poll(() => checks).toBeGreaterThan(previous);
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Listening");
    await expect(page.getByTestId("listening-timer")).toBeVisible();
    await expect(row).toHaveCount(0);
    await expect(card).toBeVisible();
  });
}

for (const replyLevel of ["ok", "stop"] as const) {
  test(`V5 ordinary check fails after earlier STOP; explicit retry ${replyLevel} preserves the warning and one email`, async ({ page }) => {
    test.setTimeout(45_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const marker = "The last words before the earlier warning appears.";
    let releaseStop!: () => void;
    let releaseFailure!: () => void;
    const heldStop = new Promise<void>(resolve => { releaseStop = resolve; });
    const heldFailure = new Promise<void>(resolve => { releaseFailure = resolve; });
    let stopRequest = false;
    let markerRequests = 0;
    let retry = false;
    let posts = 0;
    await routeChecks(page, sampleReply);
    await page.route("**/api/helper-email", route => {
      posts++;
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true,"id":"test"}' });
    });
    await page.route("**/api/check", async route => {
      const body = route.request().postDataJSON();
      if (String(body.text).includes(marker)) {
        markerRequests++;
        if (retry) return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok:true, seq:body.seq, level:replyLevel, notes:["Do not replace the warning"], reasons:[{ quote:marker, why:"This must not replace the existing reason." }], highlight:0 }) });
        await heldFailure;
        return route.fulfill({ status: 503, contentType: "application/json", body: '{"ok":false,"error":"unavailable"}' });
      }
      if (String(body.text).includes("Read me the code")) { stopRequest = true; await heldStop; }
      await route.fallback();
    });
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await expect(page.getByTestId("tip-card").getByRole("heading")).toHaveText("No warning signs yet");
    await say(page, SAMPLE_LINES[4]);
    await expect.poll(() => stopRequest).toBe(true);
    await page.waitForTimeout(SUPERSEDE_AFTER_MS + 200);
    await say(page, marker);
    await expect.poll(() => markerRequests).toBe(1);
    releaseStop();
    const card = page.getByTestId("status-stop");
    await expect(card).toBeVisible();
    await expect.poll(() => posts).toBe(1);
    await expect(page.getByTestId("stop-quote")).toBeVisible();
    const reason = await page.getByTestId("stop-why").innerText();
    const quote = await page.getByTestId("stop-quote").innerText();
    releaseFailure();
    await expect(page.getByTestId("listening-status")).toHaveText("Not checking");
    await expect(page.getByTestId("not-checking-row")).toBeVisible();
    retry = true;
    await page.getByTestId("not-checking-try-again").click();
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Listening");
    await expect(page.getByTestId("not-checking-row")).toHaveCount(0);
    await expect(card).toBeVisible();
    await expect(page.getByTestId("stop-why")).toHaveText(reason);
    await expect(page.getByTestId("stop-quote")).toHaveText(quote);
    await page.waitForTimeout(3000);
    expect(markerRequests).toBe(2);
    expect(posts).toBe(1);
  });
}

for (const size of [{ width: 1366, height: 568 },{ width: 1024, height: 600 }]) for (const helper of [SARAH, null]) {
  test(`V5 200% short laptop STOP fully shows both headings ${size.width}x${size.height} ${helper ? "with" : "without"} helper`, async ({ page }, testInfo) => {
    await page.setViewportSize(size);
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[4]);
    const card = page.getByTestId("status-stop");
    await expect(card).toBeVisible();
    const fit = await card.evaluate(el => {
      const view = el.closest(".v5-status-scroll")!.getBoundingClientRect();
      const stop = el.querySelector(".stop-word")!.getBoundingClientRect();
      const line = el.querySelector(".stop-line")!.getBoundingClientRect();
      return { top: view.top, bottom: view.bottom, stopTop: stop.top, instructionBottom: line.bottom, wordSize: getComputedStyle(el.querySelector(".stop-word")!).fontSize };
    });
    await page.screenshot({ path: testInfo.outputPath(`short-laptop-stop-${helper ? "helper" : "no-helper"}-${size.width}x${size.height}-200.png`) });
    expect(fit.stopTop).toBeGreaterThanOrEqual(fit.top);
    console.log("SHORT LAPTOP", JSON.stringify({ size, helper: !!helper, ...fit, spare:fit.bottom-fit.instructionBottom }));
    expect(fit.wordSize).toBe("80px");
    expect(fit.bottom - fit.instructionBottom, JSON.stringify(fit)).toBeGreaterThanOrEqual(16);
    await expect(card.getByTestId("stop-call")).toHaveCount(helper ? 1 : 0);
    await expect(page.getByTestId("i-hung-up")).toBeInViewport({ ratio: 0.99 });
  });
}
