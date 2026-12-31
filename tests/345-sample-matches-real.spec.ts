import { waitForWarningScrollHold } from "./helpers";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import {
  openScripted,
  routeChecks,
  sampleReply,
  SAMPLE_LINES,
  SARAH,
  say,
} from "./listening-script";

// Issue #345: a sample ends on the same saved call a real call would, so the
// sample's saved call matches a real product one. Keyless: scripted sample
// source, stubbed /api/check. No paid calls: every route that could send mail
// is counted, and samples must send none.

async function seedHelper(page: import("@playwright/test").Page, helper: unknown) {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async (h) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper(h);
  }, helper);
}

async function seedCall(page: import("@playwright/test").Page, id: string, demo: true | undefined) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(
    async ({ callId, isDemo }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall({
        id: callId,
        startTime: new Date().toISOString(),
        length: 120,
        title: isDemo ? "Sample call" : "Call from 555-0123",
        about: isDemo ? [] : ["Thursday at 2 pm"],
        notes: ["First note."],
        fullText: "Full call text.",
        verdict: "careful",
        reasons: [{ quote: "read me the code", why: "They want your code." }],
        todoStates: {},
        falseAlarm: false,
        hungUp: true,
        ...(isDemo ? { demo: true } : {}),
      });
    },
    { callId: id, isDemo: demo },
  );
}

async function trackSummaryScroll(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    const events: unknown[] = [];
    (window as any).__summaryScrollEvents = events;
    const note = (kind: string, ...details: unknown[]) => events.push({ kind, y: scrollY, details });
    const scrollTo = window.scrollTo.bind(window);
    window.scrollTo = ((...args: any[]) => { note("window.scrollTo", ...args); return (scrollTo as any)(...args); }) as typeof window.scrollTo;
    const scrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (options) { note("scrollIntoView", this.getAttribute("data-testid") || this.tagName, options); return scrollIntoView.call(this, options); };
    const focus = HTMLElement.prototype.focus;
    HTMLElement.prototype.focus = function (options) { note("focus", this.getAttribute("data-testid") || this.tagName, options); return focus.call(this, options); };
    const router = (window as any).next?.router;
    if (router) {
      const replace = router.replace.bind(router);
      router.replace = (...args: unknown[]) => { note("router.replace", ...args); return replace(...args); };
    }
    window.addEventListener("scroll", () => note("scroll event"), { passive: true });
  });
}

test.describe("345 saved call titles", () => {
  test("title Sample call, meta drops Sample call, in both contrasts", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const contrast of ["normal", "high"] as const) {
      await seedSettings(page, { textStep: 0, contrast });
      await seedCall(page, `sample-title-${contrast}`, true);
      await page.goto(`${APP}call?id=sample-title-${contrast}`);
      await waitForHydration(page);
      await expect(page.getByTestId("call-title")).toHaveText("Sample call");
      const meta = await page.getByTestId("call-facts").textContent();
      expect(meta ?? "", `meta drops Sample call (${contrast})`).not.toContain("Sample call");
      expect(meta ?? "", `meta keeps date, length and hung-up (${contrast})`).toMatch(/Today, .* · 2 minutes · You hung up/);
    }
  });
});

/**
 * Wrap Next's router on the page that's already open (addInitScript only runs
 * on page loads, so it never fires for a move inside the page): when /demo
 * calls router.replace("/listening?demoSample=1"), send it to the scripted
 * sample instead. Everything stays client-side, so the remembered start in
 * module memory survives. window.next.router is there after hydration, so no
 * polling is needed.
 */
async function wrapDemoReplace(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    const r = (window as unknown as { next?: { router?: Record<string, unknown> } }).next?.router;
    if (!r) throw new Error("window.next.router is not ready");
    if ((r["replace"] as { __mchWrapped?: boolean }).__mchWrapped) return;
    for (const m of ["replace", "push"]) {
      const orig = (r[m] as (...a: unknown[]) => unknown).bind(r);
      const fn = (url: unknown, ...rest: unknown[]) => {
        if (
          typeof url === "string" &&
          url.includes("/listening?demoSample=1") &&
          !url.includes("audioSource")
        ) {
          url = url + "&audioSource=script";
        }
        return orig(url, ...rest);
      };
      (fn as { __mchWrapped?: boolean }).__mchWrapped = true;
      r[m] = fn;
    }
  });
}

/** Wait until the scripted sample harness is driving the listening screen. */
async function waitScripted(page: import("@playwright/test").Page) {
  await page.getByTestId("listening-pill").waitFor();
  await page.waitForFunction(
    () => !!(window as unknown as { __myCallHelperScript?: unknown }).__myCallHelperScript,
  );
}

/** Delete every saved call, so My calls is empty for the next sample start. */
async function clearCalls(page: import("@playwright/test").Page) {
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    const calls = await db.getAllCalls();
    for (const c of calls) await db.deleteCall(c.id);
  });
}

/** Route stubs for a full keyless sample drive: stubbed checks, stubbed summary. */
async function stubSample(page: import("@playwright/test").Page) {
  await routeChecks(page, sampleReply);
  await page.route("**/api/summary", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, title: "Sample call", about: [], verdict: "stop", reasons: [], todo: [] }),
    }),
  );
}

/** Drive the scripted sample already on screen to STOP. */
async function driveToStop(page: import("@playwright/test").Page) {
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
}

/**
 * Press a demo link (so the start page is remembered), wait for the press to
 * land on /listening, then move to the scripted sample without a reload and
 * drive it to STOP.
 */
async function startSampleFrom(page: import("@playwright/test").Page, link: import("@playwright/test").Locator) {
  await wrapDemoReplace(page);
  await link.click();
  await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
  await waitScripted(page);
  await driveToStop(page);
  await page.getByTestId("i-hung-up").click();
  await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
}

test.describe("345 back arrow", () => {
  test("from My calls: the saved call goes back to My calls", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await stubSample(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await startSampleFrom(page, page.getByTestId("try-sample-call"));
    await page.getByTestId("top-bar-back").click();
    await expect(page).toHaveURL(/\/my-calls$/);
  });

  test("from Help: the saved call goes back to Help", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await stubSample(page);
    await page.goto(`${APP}help`);
    await waitForHydration(page);
    await startSampleFrom(page, page.getByRole("link", { name: "Try a sample call" }).first());
    const back = page.getByTestId("top-bar-back");
    await expect(back).toHaveText("‹ Back");
    await expect(back).toHaveAttribute("href", "/help");
    await back.click();
    await expect(page).toHaveURL(/\/help$/);
  });

  test("from the demo page: the saved call goes back to the front page", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await stubSample(page);
    await page.goto(`${APP}help`);
    await waitForHydration(page);
    await wrapDemoReplace(page);
    await page.evaluate(() => {
      const r = (window as unknown as { next: { router: { push: (u: string) => void } } }).next.router;
      r.push("/demo");
    });
    await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
    await waitScripted(page);
    await driveToStop(page);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("top-bar-back").click();
    await expect(page).toHaveURL(APP);
  });

  test("from the front page: the saved call goes back to the front page", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await stubSample(page);
    await page.goto(APP);
    await waitForHydration(page);
    await startSampleFrom(page, page.getByTestId("welcome-try-sample"));
    await page.getByTestId("top-bar-back").click();
    await expect(page).toHaveURL(APP);
  });

  test("after a reload from Help: the saved call falls back to My calls", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await stubSample(page);
    await page.goto(`${APP}help`);
    await waitForHydration(page);
    await startSampleFrom(page, page.getByRole("link", { name: "Try a sample call" }).first());
    await page.reload();
    await waitForHydration(page);
    // The reload empties the in-memory start, so the arrow falls back.
    await page.getByTestId("top-bar-back").click();
    await expect(page).toHaveURL(/\/my-calls$/);
  });

  test("with a person: the saved call goes back to My calls", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedHelper(page, SARAH);
    await stubSample(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await startSampleFrom(page, page.getByTestId("try-sample-call"));
    await page.getByTestId("top-bar-back").click();
    await expect(page).toHaveURL(/\/my-calls$/);
  });

  test("a real call goes back to My calls", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedCall(page, "real-back-1", undefined);
    await page.goto(`${APP}call?id=real-back-1`);
    await waitForHydration(page);
    await page.getByTestId("top-bar-back").click();
    await expect(page).toHaveURL(/\/my-calls$/);
  });
});

test.describe("345 STOP person line on a sample", () => {
  test("with a person who has an email: the sample email line, and no post", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    let posted = 0;
    const countPosts = async () => {
      // After stubSample: routeChecks() also stubs this URL, and the later
      // registration wins, so the counter must come last.
      await page.route("**/api/helper-email", (r) => {
        posted += 1;
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "x" }) });
      });
    };
    await seedHelper(page, { name: "Sarah", email: "sarah@example.com", phone: "" });
    await stubSample(page);
    await countPosts();
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await wrapDemoReplace(page);
    await page.getByTestId("try-sample-call").click();
    await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
    await waitScripted(page);
    await driveToStop(page);
    await expect(page.getByTestId("stop-email-status")).toHaveText("On a real call, I'd email Sarah now.");
    expect(posted, "samples never send the helper email").toBe(0);
  });

  test("with no person: the reminder instead of Call someone you trust, and no post", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    let posted = 0;
    const countPosts = async () => {
      // After stubSample: routeChecks() also stubs this URL, and the later
      // registration wins, so the counter must come last.
      await page.route("**/api/helper-email", (r) => {
        posted += 1;
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "x" }) });
      });
    };
    await stubSample(page);
    await countPosts();
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await wrapDemoReplace(page);
    await page.getByTestId("try-sample-call").click();
    await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
    await waitScripted(page);
    await driveToStop(page);
    await expect(page.getByTestId("stop-call-trust")).toHaveText(
      "On a real call, I'd remind you to call someone you trust.",
    );
    expect(posted, "samples never send the helper email").toBe(0);
  });

  test("after hanging up the sample ends listening and opens the practice page while the summary writes", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    let posts = 0;
    await page.route("**/api/summary", async (r) => {
      posts++;
      await held;
      await r.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, title: "Sample call", about: [], verdict: "stop", reasons: [], todo: [] }),
      });
    });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await wrapDemoReplace(page);
    await page.getByTestId("try-sample-call").click();
    await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
    await waitScripted(page);
    await driveToStop(page);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("after-card")).toBeVisible();
    await expect(page.getByTestId("listening-problem-status")).toHaveText("Call ended");
    await expect(page.getByTestId("listening-timer")).toHaveCount(0);
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("practice-bar")).toContainText("That was a practice call");
    await expect(page.getByTestId("call-more")).toBeVisible();
    await expect(page.getByTestId("call-writing")).toHaveText("Writing your summary…");
    await expect.poll(() => posts).toBe(1);
    release();
    await expect(page.getByTestId("call-writing")).toHaveCount(0);
    await expect(page.getByTestId("call-title")).toHaveText("Sample call");
    await expect(page.getByTestId("practice-bar")).toBeVisible();
    expect(posts).toBe(1);
  });

  test("with a person who has no email: no person line", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await seedHelper(page, { name: "Sarah", email: "", phone: "" });
    await stubSample(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await wrapDemoReplace(page);
    await page.getByTestId("try-sample-call").click();
    await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
    await waitScripted(page);
    await driveToStop(page);
    await expect(page.getByTestId("stop-email-status")).toHaveCount(0);
    await expect(page.getByTestId("stop-call-trust")).toHaveCount(0);
  });

  test("STOP with a long name and email: the sample line fits at 390x844 and 320x568, 100% and 200%", async ({
    page,
  }) => {
    const longName = "Alexandria Constantine Worthington-Smythe";
    for (const size of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      for (const textStep of [0, 4] as const) {
        await page.setViewportSize(size);
        await seedSettings(page, { textStep, contrast: "normal" });
        await seedHelper(page, { name: longName, email: "alexandria@example.com", phone: "" });
        await stubSample(page);
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await clearCalls(page);
        await page.reload();
        await waitForHydration(page);
        await wrapDemoReplace(page);
        await page.getByTestId("try-sample-call").click();
        await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
        await waitScripted(page);
        await driveToStop(page);
        const line = page.getByTestId("stop-email-status");
        await expect(line).toContainText(longName);
        // The whole line shows: scrolled to its start, fully on screen, not
        // clipped, with no sideways scroll.
        await waitForWarningScrollHold(page);
        await line.evaluate((el) => el.scrollIntoView({ block: "start" }));
        const m = await page.evaluate(() => {
          const r = document.querySelector('[data-testid="stop-email-status"]')!.getBoundingClientRect();
          const el = document.querySelector('[data-testid="stop-email-status"]') as HTMLElement;
          return {
            topIn: r.top >= -1 && r.top <= window.innerHeight + 1,
            bottomIn: r.bottom <= window.innerHeight + 1,
            clipped: el.scrollHeight - el.clientHeight,
            overflowX: document.documentElement.scrollWidth - window.innerWidth,
          };
        });
        expect(m.overflowX, `${size.width}x${size.height} step ${textStep}: no sideways scroll`).toBeLessThanOrEqual(0);
        expect(m.clipped, `${size.width}x${size.height} step ${textStep}: person line not clipped`).toBeLessThanOrEqual(1);
        expect(m.topIn, `${size.width}x${size.height} step ${textStep}: person line starts on screen`).toBe(true);
        expect(m.bottomIn, `${size.width}x${size.height} step ${textStep}: person line ends on screen`).toBe(true);
      }
    }
  });

  test("STOP with no person: the reminder line fits at 320x568 and 200%", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await stubSample(page);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await wrapDemoReplace(page);
    await page.getByTestId("try-sample-call").click();
    await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
    await waitScripted(page);
    await driveToStop(page);
    const line = page.getByTestId("stop-call-trust");
    await expect(line).toHaveText("On a real call, I'd remind you to call someone you trust.");
    await waitForWarningScrollHold(page);
    await line.evaluate((el) => el.scrollIntoView({ block: "start" }));
    const m = await page.evaluate(() => {
      const r = document.querySelector('[data-testid="stop-call-trust"]')!.getBoundingClientRect();
      return { topIn: r.top >= -1 && r.top <= window.innerHeight + 1 };
    });
    expect(m.topIn, "reminder line starts on screen").toBe(true);
  });

  test("the sample bar parts show fully at 200% on 390x844 and 320x568", async ({ page }) => {
    for (const size of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(size);
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      await stubSample(page);
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await clearCalls(page);
      await page.reload();
      await waitForHydration(page);
      await wrapDemoReplace(page);
      await page.getByTestId("try-sample-call").click();
      await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
      await waitScripted(page);
      await driveToStop(page);
      await page.getByTestId("i-hung-up").click();
      await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
      // The V5 practice card has a heading and body, with the Start action in
      // the bottom bar. Each must be reachable whole and uncovered.
      const parts = [
        { name: "practice heading", selector: '[data-testid="practice-bar"] h2' },
        { name: "practice body", selector: '[data-testid="practice-bar"] [data-v5-card] p' },
        { name: "Start a real call", selector: '[data-call-action="start-real-call"]' },
      ];
      for (const part of parts) {
        await expect(page.locator(part.selector)).toBeVisible();
        const m = await page.evaluate(async sel => {
          const el = document.querySelector<HTMLElement>(sel)!;
          el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
          await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          const start = document.querySelector<HTMLElement>('[data-call-action="start-real-call"]')!;
          const dock = start.parentElement!;
          const dockTop = getComputedStyle(dock).position === "fixed" && start !== el ? dock.getBoundingClientRect().top : innerHeight;
          const headerBottom = document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect().bottom;
          return {
            top: r.top, bottom: r.bottom, lowerEdge: dockTop, headerBottom,
            covered: !hit || (hit !== el && !el.contains(hit)),
            overflowX: document.documentElement.scrollWidth - innerWidth,
          };
        }, part.selector);
        console.log("V5 practice fit", size.width, part.name, JSON.stringify(m));
        expect(m.overflowX, `${part.name} no sideways scroll`).toBeLessThanOrEqual(0);
        expect(m.top, `${part.name} clears top bar`).toBeGreaterThanOrEqual(m.headerBottom - 1);
        expect(m.bottom, `${part.name} clears bottom bar`).toBeLessThanOrEqual(m.lowerEdge + 1);
        expect(m.covered, `${part.name} uncovered`).toBe(false);
      }
    }
  });

  test("a held sample summary can arrive while reading the practice body without moving it under the dock", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast: "normal" });
    await stubSample(page);
    let started = false;
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/api/summary", async route => { started = true; await held; await route.fallback(); });
    try {
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await clearCalls(page);
      await page.reload();
      await waitForHydration(page);
      await wrapDemoReplace(page);
      await page.getByTestId("try-sample-call").click();
      await waitScripted(page);
      await driveToStop(page);
      await page.getByTestId("i-hung-up").click();
      await expect(page.getByTestId("call-writing")).toBeVisible({ timeout: 20_000 });
      await expect.poll(() => started).toBe(true);
      const body = page.locator('[data-testid="practice-bar"] [data-v5-card] p');
      await waitForWarningScrollHold(page);
      await body.evaluate(el => el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
      await page.evaluate(() => document.fonts.ready);
      const measure = () => body.evaluate(async el => {
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const rect = el.getBoundingClientRect();
        const dock = document.querySelector('[data-call-action="start-real-call"]')!.parentElement!.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
        return { top: rect.top, bottom: rect.bottom, dock: dock.top, scroll: window.scrollY, uncovered: !!hit && (hit === el || el.contains(hit)) };
      });
      const before = await measure();
      expect(before.scroll).toBeGreaterThan(0);
      await expect(page).toHaveURL(/writing=1/);
      await trackSummaryScroll(page);
      expect(before.bottom).toBeLessThanOrEqual(before.dock);
      expect(before.uncovered).toBe(true);
      release();
      await expect(page.getByTestId("call-writing")).toHaveCount(0);
      await expect(page).toHaveURL(/\/call\?id=[^&]+$/);
      const after = await measure();
      const events = await page.evaluate(() => (window as any).__summaryScrollEvents);
      console.log("V5 practice body across actual summary arrival and address replacement", JSON.stringify({ before, after, events }));
      expect(after.bottom).toBeLessThanOrEqual(after.dock);
      expect(after.uncovered).toBe(true);
      expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(1);
      expect(after.scroll).toBe(before.scroll);
    } finally { release(); }
  });

});

test.describe("345 real beside sample, English only", () => {
  test("same STOP, only the person line differs; the sample sends nothing", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    let posted = 0;
    const countPosts = async () => {
      // After stubSample: routeChecks() also stubs this URL, and the later
      // registration wins, so the counter must come last.
      await page.route("**/api/helper-email", (r) => {
        posted += 1;
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, id: "x" }) });
      });
    };
    await seedHelper(page, { name: "Sarah", email: "sarah@example.com", phone: "" });
    // Sample first, while My calls is still empty: the sample line, no post.
    await stubSample(page);
    await countPosts();
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await wrapDemoReplace(page);
    await page.getByTestId("try-sample-call").click();
    await expect(page).toHaveURL(/\/listening/, { timeout: 15_000 });
    await waitScripted(page);
    await driveToStop(page);
    await expect(page.getByTestId("stop-email-status")).toHaveText("On a real call, I'd email Sarah now.");
    expect(posted, "the sample sends nothing").toBe(0);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("practice-bar")).toBeVisible();
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    // Then the real call: the real email line instead, and it posts.
    await routeChecks(page, sampleReply);
    await page.route("**/api/summary", (r) =>
      r.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, title: "Call", about: [], verdict: "stop", reasons: [], todo: [] }),
      }),
    );
    await countPosts();
    await openScripted(page);
    for (const line of SAMPLE_LINES) await say(page, line);
    await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah at");
    expect(posted, "the real call sends the helper email").toBe(1);
    await page.getByTestId("i-hung-up").click();
    await expect(page.getByTestId("call-summary")).toBeVisible({ timeout: 20_000 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
  });

});


test("a held real summary preserves the reader's scroll through writing address replacement", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as any).__myCallHelperDb;
    await db.putCall({ id: "held-real-scroll", title: "Call from the bank", startTime: new Date().toISOString(), length: 60, about: [],
      notes: ["A caller asked for a code."], fullText: "A caller asked for a code.", verdict: "stop", checked: true,
      reasons: [{ quote: "A caller asked for a code.", why: "A real bank never asks for it." }], todoStates: {}, falseAlarm: false, hungUp: true });
  });
  let release!: () => void;
  let started = false;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/summary", async route => {
    started = true; await held;
    await route.fulfill({ json: { ok: true, title: "Call from the bank", about: [], verdict: "stop", reasons: [], todo: [] } });
  });
  try {
    await page.goto(`${APP}call?id=held-real-scroll&writing=1`);
    await expect(page.getByTestId("call-writing")).toBeVisible();
    await expect.poll(() => started).toBe(true);
    const title = page.getByTestId("call-title");
    await title.evaluate(el => el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }));
    const measure = () => title.evaluate(async el => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      return { scroll: window.scrollY, top: el.getBoundingClientRect().top };
    });
    const before = await measure();
    expect(before.scroll).toBeGreaterThan(0);
    await trackSummaryScroll(page);
    release();
    await expect(page.getByTestId("call-writing")).toHaveCount(0);
    await expect(page).toHaveURL(/\/call\?id=held-real-scroll$/);
    const after = await measure();
    const events = await page.evaluate(() => (window as any).__summaryScrollEvents);
    console.log("V5 real summary address replacement", JSON.stringify({ before, after, events }));
    expect(after.scroll).toBe(before.scroll);
    expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(1);
  } finally { release(); }
});
