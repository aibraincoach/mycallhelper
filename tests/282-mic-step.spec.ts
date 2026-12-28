import { expect, test } from "./fixtures";
import { APP, midWordBreaks, proofPath, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Mic step (board Missing-C frame 10): top bar with round back, "Step 1 of 2", ? and Aa;
// Literata title "Let me hear the call."; the lead line with bold Allow; the two-paragraph
// privacy notice (#344) above a grey sample of the browser prompt
// (Use your microphone? Block / Allow), hidden on phones under 860px tall and at 175%+;
// the olive "Allow the microphone" button pinned at the bottom in a 64px bar (#406)
// with the underlined "I pressed Block by mistake" link under it; in the Q17 proposal
// cells the link scrolls with the words instead and only the button stays pinned.
// No mid-word breaks at 175-200% on phones, including 320x568 200%.

test.describe("mic step", () => {
  test("390x844 100%: top bar, title, prompt sample, muted line, button and Block link", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    // Issue 406: the pill only shows in More below cells; this one is pinned.
    await expect(page.getByTestId("more-below")).toHaveCount(0);
    // Top bar: round back, Step 1 of 2, ? and Aa.
    await expect(page.getByTestId("top-bar-my-calls")).toBeVisible();
    await expect(page.getByTestId("top-bar-step-title")).toHaveText("Step 1 of 2");
    await expect(page.getByTestId("top-bar-help")).toBeVisible();
    await expect(page.getByTestId("text-size-trigger")).toBeVisible();
    const title = page.locator("h1");
    await expect(title).toHaveText("Let me hear the call.");
    expect(await title.evaluate((el) => getComputedStyle(el).fontFamily.toLowerCase())).toContain("literata");
    await expect(page.getByTestId("allow-microphone-screen").locator("p").first()).toContainText("Your browser will ask to use the microphone. Press Allow.");
    // Grey sample of the browser prompt (hidden on phones under 860px tall, per #406).
    const sample = page.getByTestId("allow-prompt-sample");
    await expect(sample).toBeHidden();
    // Privacy notice (#344): sent, then why, above the drawing.
    const note = page.getByTestId("allow-quiet-note");
    await expect(note).toHaveText(
      "The sound and words of your call are sent over the internet to OpenAI and Fireworks, so I can write notes and check for scams. I don't keep a recording. I also send OpenAI a random code for this time you have the app open, to help prevent misuse.",
    );
    await expect(page.getByTestId("allow-notice-why")).toHaveText(
      "We need this information in order to protect you. We use this data to improve, and we use this data for ethical purposes only.",
    );
    // Button and underlined link.
    const btn = page.getByTestId("allow-continue");
    await expect(btn).toHaveText("Allow the microphone");
    expect(await btn.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(70, 82, 26)");
    const link = page.getByTestId("allow-blocked-link");
    await expect(link).toHaveText("I pressed Block by mistake");
    expect(await link.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
    // Pinned to the bottom on the phone at 100%: the button sits near the bottom edge.
    const box = (await btn.boundingBox())!;
    expect(box.y + box.height).toBeGreaterThan(700);
    await page.screenshot({ path: proofPath("micstep/phone-mic-step.png") });
    // The link shows the blocked help and turns the button into Try again.
    await link.click();
    await expect(page.getByTestId("allow-blocked")).toContainText("The microphone is blocked.");
    await expect(btn).toHaveText("Try again");
  });

  test("1440x900: the same content in a centred column", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId("more-below")).toHaveCount(0);
    await expect(page.locator("h1")).toHaveText("Let me hear the call.");
    const wideSample = page.getByTestId("allow-prompt-sample");
    await expect(wideSample).toBeVisible();
    await expect(wideSample).toContainText("Use your microphone?");
    await expect(wideSample).toContainText("Block");
    await expect(wideSample).toContainText("Allow");
    await expect(page.getByTestId("allow-quiet-note")).toBeVisible();
    await expect(page.getByTestId("allow-continue")).toBeVisible();
    await page.screenshot({ path: proofPath("micstep/laptop-mic-step.png") });
  });

  for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 780 }] as const) {
    test(`${vp.width}x${vp.height} 100%: the whole notice reads before the button, nothing under it`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await page.goto(`${APP}allow-microphone`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      // Issue 406: the pill only shows in More below cells; these are pinned.
      await expect(page.getByTestId("more-below")).toHaveCount(0);
      const m = await page.evaluate(() => {
        const why = document.querySelector('[data-testid="allow-notice-why"]')!.getBoundingClientRect();
        const btn = document.querySelector('[data-testid="allow-continue"]')!.getBoundingClientRect();
        return {
          whyBottom: why.bottom,
          btnTop: btn.top,
          btnBottom: btn.bottom,
          overlap: btn.top < why.bottom - 0.5 && btn.bottom > why.top + 0.5,
          viewport: window.innerHeight,
        };
      });
      expect(m.whyBottom, "the notice bottom is above the bottom of the visible area").toBeLessThanOrEqual(
        m.viewport,
      );
      expect(m.overlap, "the button does not cover the notice").toBe(false);
      expect(m.btnTop, "the button sits below the notice").toBeGreaterThanOrEqual(m.whyBottom - 0.5);
    });
  }

  // PR #406 corrections 1-2: on phones under 500px wide the bar stays pinned at the
  // bottom with a 64px button, and the drawing hides on phones under 860px tall.
  for (const vp of [{ width: 375, height: 667 }, { width: 360, height: 640 }, { width: 320, height: 568 }] as const) {
    test(`${vp.width}x${vp.height} 100%: pinned bar, 64px button, drawing hidden`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await page.goto(`${APP}allow-microphone`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      // The added disclosure needs the existing scroll affordance at 360x640 and smaller.
      if (vp.width <= 360) await expect(page.getByTestId("more-below")).toBeVisible();
      else await expect(page.getByTestId("more-below")).toHaveCount(0);
      await expect(page.getByTestId("allow-prompt-sample")).toBeHidden();
      const m = await page.evaluate(() => {
        const bar = document.querySelector('[data-testid="allow-continue"]')!.parentElement!;
        const btn = document.querySelector('[data-testid="allow-continue"]')!.getBoundingClientRect();
        const bcs = getComputedStyle(bar);
        return {
          barBottom: bar.getBoundingClientRect().bottom,
          barPadTop: bcs.paddingTop,
          barBorderTop: bcs.borderTopWidth,
          btnHeight: btn.height,
          btnBottom: btn.bottom,
          viewport: window.innerHeight,
        };
      });
      expect(m.barBottom, "the bar is pinned to the bottom").toBeGreaterThanOrEqual(m.viewport - 1);
      expect(m.btnHeight, "the button is 64px tall").toBeGreaterThanOrEqual(63.5);
      expect(m.btnHeight, "the button is 64px tall").toBeLessThanOrEqual(64.5);
      expect(m.barPadTop, "16px padding above the button").toBe("16px");
      expect(m.barBorderTop, "1px hairline on top of the bar").toBe("1px");
      expect(m.btnBottom, "the button is on screen").toBeLessThanOrEqual(m.viewport);
    });
  }

  // At 360x640 the longer notice is readable through the existing scrolling pane.
  test("360x640 100%: the complete notice is reachable above the pinned button", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.getByTestId("more-below")).toBeVisible();
    await page.getByTestId("allow-notice-why").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("allow-notice-why")).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId("allow-continue")).toBeInViewport({ ratio: 1 });
    const m = await page.evaluate(() => {
      const why = document.querySelector('[data-testid="allow-notice-why"]')!.getBoundingClientRect();
      const bar = document.querySelector('[data-testid="allow-continue"]')!.parentElement!.getBoundingClientRect();
      return {
        whyBottom: why.bottom,
        barTop: bar.top,
        scroll: document.documentElement.scrollHeight - window.innerHeight,
        scrollX: document.documentElement.scrollWidth - window.innerWidth,
        viewport: window.innerHeight,
      };
    });
    expect(m.whyBottom, "the notice ends above the bar").toBeLessThanOrEqual(m.barTop);
    expect(m.scroll, "no page scroll").toBeLessThanOrEqual(1);
    expect(m.scrollX, "no sideways scroll").toBeLessThanOrEqual(0);
  });

  // PR #406: at 175%+ the drawing hides. Where three lines of the notice fit, the bar stays
  // pinned and the long notice scrolls above it; no words are hidden or cut off.
  for (const vp of [
    { width: 390, height: 844, steps: [3, 4] },
    { width: 360, height: 780, steps: [3] },
  ] as const)
    for (const step of vp.steps) {
      const pct = step === 3 ? 175 : 200;
      test(`${vp.width}x${vp.height} ${pct}%: drawing hidden, bar pinned, nothing clipped`, async ({ page }) => {
        await page.setViewportSize(vp);
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(`${APP}allow-microphone`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        await expect(page.getByTestId("more-below"), "there is more to read").toBeVisible();
        await expect(page.getByTestId("allow-prompt-sample")).toBeHidden();
        const m = await page.evaluate(() => {
          const bar = document.querySelector('[data-testid="allow-continue"]')!.parentElement!;
          const btn = document.querySelector('[data-testid="allow-continue"]')!;
          const note = document.querySelector('[data-testid="allow-quiet-note"]')!;
          const scroller = document.querySelector('[data-testid="allow-scroll"]')!;
          const br = btn.getBoundingClientRect();
          const nr = note.getBoundingClientRect();
          const sr = scroller.getBoundingClientRect();
          // Only the on-screen slice of the notice counts: tall content scrolls
          // under the pinned bar by design, clipped by the scroll container.
          const visTop = Math.max(nr.top, sr.top);
          const visBottom = Math.min(nr.bottom, sr.bottom);
          return {
            barBottom: bar.getBoundingClientRect().bottom,
            btnHeight: br.height,
            overlapNote:
              visTop < visBottom - 0.5 && br.top < visBottom - 0.5 && br.bottom > visTop + 0.5,
            scrollX: document.documentElement.scrollWidth - window.innerWidth,
            viewport: window.innerHeight,
          };
        });
        expect(m.barBottom, "the bar stays pinned to the bottom").toBeGreaterThanOrEqual(m.viewport - 1);
        expect(m.btnHeight, "the button stays 64px tall").toBeGreaterThanOrEqual(63.5);
        expect(m.overlapNote, "the button does not cover the notice").toBe(false);
        expect(m.scrollX, "no sideways scroll").toBe(0);
        expect(await midWordBreaks(page), "no mid-word breaks").toEqual([]);
        // Proposal (designer Q17): every cell in this loop is a proposal cell, so the
        // title scrolls away with the rest when scrolled to the bottom.
        const yBefore = (await page.locator("h1").boundingBox())!.y;
        await page.evaluate(() => {
          const s = document.querySelector('[data-testid="allow-scroll"]')!;
          s.scrollTop = s.scrollHeight;
        });
        const titleBox = await page.locator("h1").boundingBox();
        expect(titleBox, "the title exists").not.toBeNull();
        expect(titleBox!.y, "the title scrolls away with the rest").toBeLessThan(yBefore - 0.5);
      });
    }
});

test("back button: /my-calls when a call is saved, / when none", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  await expect(page.getByTestId("more-below")).toHaveCount(0);
  await expect(page.getByTestId("top-bar-my-calls")).toHaveAttribute("href", "/");
  // Save a call, then open the mic step again: back goes to My calls.
  await page.goto(`${APP}my-calls`);
  await waitForHydration(page);
  await page.evaluate(async () => {
    const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.putCall({
      id: "micback-call", startTime: "2026-12-21T10:00:00.000Z", length: 60, title: "A call", about: ["x"],
      notes: [], fullText: "Hello.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false,
    });
  });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  await expect(page.getByTestId("top-bar-my-calls")).toHaveAttribute("href", "/my-calls");
});

// Issue 406: which English cells can't show three lines of the notice above a pinned bar.
// components/useBarFit.ts measures this; the list here is what it must come to.
function isMoreBelowCell(w: number, h: number, step: number): boolean {
  if (w === 320) return step >= 1;
  if (h === 640) return step >= 2;
  if (h === 780) return step === 4;
  return false;
}

const AUDIT_CELLS: ReadonlyArray<{ w: number; h: number; steps: readonly number[] }> = [
  { w: 390, h: 844, steps: [2, 3, 4] },
  { w: 360, h: 780, steps: [2, 3, 4] },
  { w: 360, h: 640, steps: [1, 2, 3, 4] },
  { w: 320, h: 568, steps: [1, 2, 3, 4] },
];

type Cell = { w: number; h: number; step: number; pct: number; contrast: "normal" | "high" };

async function openMic(page: import("@playwright/test").Page, cell: { w: number; h: number; step: number; contrast: "normal" | "high" }) {
  await page.setViewportSize({ width: cell.w, height: cell.h });
  await seedSettings(page, { textStep: cell.step, contrast: cell.contrast });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
}

const pillBox = (page: import("@playwright/test").Page) => page.getByTestId("more-below");

for (const c of AUDIT_CELLS) {
  for (const step of c.steps) {
    const pct = [100, 125, 150, 175, 200][step];
    for (const contrast of ["normal", "high"] as const) {
      const cell: Cell = { w: c.w, h: c.h, step, pct, contrast };
      const name = `${c.w}x${c.h} ${pct}% ${contrast}`;
      if (isMoreBelowCell(c.w, c.h, step)) {
        test(`${name}: pill shows, words above it, order right`, async ({ page }) => {
          await openMic(page, cell);
          const pill = pillBox(page);
          await expect(pill, "the pill shows").toBeVisible({ timeout: 10_000 });
          // 1. Allow isn't fully on screen; the pill is 44px or taller with its
          // bottom edge 12px above the screen; the fade follows the pill.
          const m = await page.evaluate(() => {
            const btn = document.querySelector('[data-testid="allow-continue"]')!.getBoundingClientRect();
            const box = document.querySelector('[data-testid="more-below"]')!;
            const pillEl = box.querySelector("button")!;
            const pr = pillEl.getBoundingClientRect();
            const fadeH = parseFloat(getComputedStyle(box, "::before").height);
            return {
              allowOffScreen: btn.top < 0 || btn.bottom > window.innerHeight + 0.5,
              pillH: pr.height,
              pillBottomGap: window.innerHeight - pr.bottom,
              fadeH,
            };
          });
          expect(m.allowOffScreen, "Allow is not fully on screen at the top").toBe(true);
          expect(m.pillH, "the pill is 44px or taller").toBeGreaterThanOrEqual(44);
          expect(m.pillBottomGap, "the pill sits 12px above the screen edge").toBeGreaterThanOrEqual(11);
          expect(m.pillBottomGap, "the pill sits 12px above the screen edge").toBeLessThanOrEqual(13);
          // Designer Dec 25: the fade is the pill plus 36px, not 48px.
          expect(m.fadeH, "the fade reaches 24px above the pill").toBeGreaterThanOrEqual(m.pillH + 36 - 4);
          expect(m.fadeH, "the fade reaches 24px above the pill").toBeLessThanOrEqual(m.pillH + 36 + 4);
          // 2. At least three lines of words show above the pill, counting the
          // title and "Press Allow" (the notice alone may show none).
          const lines = await page.evaluate(() => {
            const pillTop = document.querySelector('[data-testid="more-below"] button')!.getBoundingClientRect().top;
            const parts = [
              document.querySelector("h1")!,
              ...Array.from(document.querySelector('[data-testid="allow-scroll"]')!.querySelectorAll("p")),
            ];
            let total = 0;
            for (const el of parts) {
              const r = el.getBoundingClientRect();
              const lh = parseFloat(getComputedStyle(el).lineHeight);
              total += Math.max(0, Math.min(r.bottom, pillTop) - Math.max(r.top, 0)) / lh;
            }
            return total;
          });
          expect(lines, "three lines of words show above the pill").toBeGreaterThanOrEqual(2.95);
          // 3. Top to bottom: title, lead, notice, Allow, Block link; one Block link.
          const order = await page.evaluate(() => {
            const top = (s: string) => document.querySelector(s)!.getBoundingClientRect().top;
            return {
              title: top("h1"),
              lead: top('[data-testid="allow-scroll"] p'),
              notice: top('[data-testid="allow-notice"]'),
              allow: top('[data-testid="allow-continue"]'),
              block: top('[data-testid="allow-blocked-link"]'),
            };
          });
          expect(order.title, "title first").toBeLessThan(order.lead);
          expect(order.lead, "lead second").toBeLessThan(order.notice);
          expect(order.notice, "notice third").toBeLessThan(order.allow);
          expect(order.allow, "Allow fourth").toBeLessThan(order.block);
          await expect(page.getByTestId("allow-blocked-link")).toBeVisible();
          await expect(page.getByTestId("allow-blocked-link-scroll")).toBeHidden();
          // 7. No sideways scroll, no mid-word breaks.
          expect(await documentScrollX(page), "no sideways scroll").toBeLessThanOrEqual(0);
          expect(await midWordBreaks(page), "no mid-word breaks").toEqual([]);
          await page.screenshot({ path: proofPath(`micstep/more-below-${c.w}x${c.h}-${pct}-${contrast}-top.png`) });
        });

        test(`${name}: pressing the pill walks down to Allow`, async ({ page }) => {
          await openMic(page, cell);
          const box = pillBox(page);
          await expect(box, "the pill shows").toBeVisible({ timeout: 10_000 });
          const btn = page.locator('[data-testid="more-below"] button');
          for (let i = 0; i < 12; i++) {
            if ((await box.getAttribute("data-shown")) === "false") break;
            // 4. The last whole line above the pill stays on screen after each press.
            // The point 70px above the pill can land in a paragraph gap, so walk
            // up in 8px steps to the nearest words element (never the top bar).
            const before = await page.evaluate(() => {
              document.querySelectorAll("[data-mch-mark]").forEach((e) => e.removeAttribute("data-mch-mark"));
              const pillTop = document.querySelector('[data-testid="more-below"] button')!.getBoundingClientRect().top;
              const cx = window.innerWidth / 2;
              for (let y = pillTop - 70; y > 0; y -= 8) {
                const found = document.elementFromPoint(cx, y)?.closest("p,h1,h2,li,button");
                if (found && !found.closest('[data-testid="top-bar"]')) {
                  found.setAttribute("data-mch-mark", "1");
                  break;
                }
              }
              const scroller = document.querySelector('[data-testid="allow-scroll"]')!;
              const pageScrolls = document.documentElement.scrollHeight - window.innerHeight > 1;
              const barBottom = document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect().bottom;
              return { pillTop, barBottom, pos: pageScrolls ? window.scrollY : scroller.scrollTop, pageScrolls };
            });
            await btn.click();
            await page.waitForTimeout(250);
            const after = await page.evaluate((wasPage) => {
              const scroller = document.querySelector('[data-testid="allow-scroll"]')!;
              const pageScrolls = document.documentElement.scrollHeight - window.innerHeight > 1;
              const el = document.querySelector("[data-mch-mark]");
              const kept = el ? el.getBoundingClientRect().bottom > 0 && el.getBoundingClientRect().top < window.innerHeight : null;
              return {
                kept,
                pos: wasPage && pageScrolls ? window.scrollY : !wasPage && !pageScrolls ? scroller.scrollTop : null,
              };
            }, before.pageScrolls);
            expect(after.kept, `press ${i + 1}: the last line above the pill stays on screen`).toBe(true);
            // 4b. No skipped lines: the words move by at most the room that
            // was above the pill, so nothing hidden under it passes off the top.
            if (after.pos !== null) {
              expect(
                after.pos - before.pos,
                `press ${i + 1}: the words move by at most the room above the pill`,
              ).toBeLessThanOrEqual(before.pillTop - before.barBottom + 1);
            }
          }
          expect(await box.getAttribute("data-shown"), "the pill hides at the end").toBe("false");
          const end = await page.evaluate(() => {
            const r = document.querySelector('[data-testid="allow-continue"]')!.getBoundingClientRect();
            return { topIn: r.top >= -0.5, bottomIn: r.bottom <= window.innerHeight + 0.5 };
          });
          expect(end.topIn && end.bottomIn, "Allow is fully on screen at the end").toBe(true);
          await page.screenshot({ path: proofPath(`micstep/more-below-${c.w}x${c.h}-${pct}-${contrast}-end.png`) });
          // Scrolling up brings it back.
          await page.evaluate(() => window.scrollBy(0, -300));
          await expect.poll(() => box.getAttribute("data-shown")).toBe("true");
        });

        test(`${name}: Tab reaches Allow and hides the pill`, async ({ page }) => {
          await openMic(page, cell);
          const box = pillBox(page);
          await expect(box, "the pill shows").toBeVisible({ timeout: 10_000 });
          // 5. Tab to Allow: fully on screen, the pill hides and never takes focus.
          let focused = false;
          for (let i = 0; i < 30; i++) {
            await page.keyboard.press("Tab");
            focused = await page.evaluate(() => document.activeElement?.getAttribute("data-testid") === "allow-continue");
            if (focused) break;
          }
          expect(focused, "Tab reaches Allow").toBe(true);
          const end = await page.evaluate(() => {
            const r = document.querySelector('[data-testid="allow-continue"]')!.getBoundingClientRect();
            return r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5;
          });
          expect(end, "Allow is fully on screen").toBe(true);
          // The pill hides right after the focus scroll; read it until it settles.
          await expect
            .poll(async () => box.getAttribute("data-shown"), { timeout: 10_000 })
            .toBe("false");
          const pillFocused = await page.evaluate(() => !!document.activeElement?.closest?.('[data-testid="more-below"]'));
          expect(pillFocused, "the pill never takes focus").toBe(false);
          await expect(box, "the pill is hidden from the accessibility tree").toHaveAttribute("aria-hidden", "true");
        });

        test(`${name}: Block message readable, Try again reachable`, async ({ page }) => {
          await openMic(page, cell);
          // 6. Press Block: the message start is on screen at once. The message
          // is taller than the room, so walk it through in small overlapping
          // steps: every line shows uncovered, none skipped. Then Try again.
          await page.getByTestId("allow-blocked-link").click();
          const msg = page.getByTestId("allow-blocked");
          await expect(msg, "the blocked message shows").toBeVisible();
          const startTop = await msg.evaluate((el) => el.getBoundingClientRect().top);
          expect(startTop, "the message starts on screen right after Block").toBeGreaterThanOrEqual(-0.5);
          // From where the person lands, scroll down in small steps: every line of the message must
          // show whole between the top bar and the pill (or the screen's edge), with nothing over it.
          const unread = await page.evaluate(async () => {
            const doc = document.scrollingElement!;
            const text = document.querySelector('[data-testid="allow-blocked"]')!;
            const range = document.createRange();
            range.selectNodeContents(text);
            const read = new Set<number>();
            const max = doc.scrollHeight - window.innerHeight;
            for (let y = doc.scrollTop; ; y = Math.min(max, y + 40)) {
              doc.scrollTo({ top: y, behavior: "instant" });
              // Two frames: the pill comes and goes with an observer.
              await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
              const top = document.querySelector('[data-testid="top-bar"]')!.getBoundingClientRect().bottom;
              const pill = document.querySelector('[data-testid="more-below"][data-shown="true"] button');
              const bottom = pill?.getBoundingClientRect().top ?? window.innerHeight;
              [...range.getClientRects()].forEach((r, line) => {
                const over = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                if (r.top >= top - 1 && r.bottom <= bottom + 1 && over === text) read.add(line);
              });
              if (y >= max) break;
            }
            return range.getClientRects().length - read.size;
          });
          expect(unread, "every line of the message can be read").toBe(0);
          const end = await page.evaluate(() => {
            const b = document.querySelector('[data-testid="allow-continue"]')!;
            const br = b.getBoundingClientRect();
            return {
              tryAgain: b.textContent,
              btnIn: br.top >= -0.5 && br.bottom <= window.innerHeight + 0.5,
            };
          });
          expect(end.tryAgain, "the button offers Try again").toContain("Try again");
          expect(end.btnIn, "Try again is reachable").toBe(true);
        });

        if (c.w === 320 && c.h === 568 && step === 4) {
          for (const lang of ["fr", "es"] as const) {
            test(`${name} ${lang}: top words, no breaks`, async ({ page }) => {
              // 7. 320x568 at 200% in French and Spanish too.
              await page.setViewportSize({ width: c.w, height: c.h });
              await seedSettings(page, { textStep: step, contrast });
              await previewLang(page, lang);
              await page.goto(`${APP}allow-microphone`);
              await waitForHydration(page);
              await page.evaluate(() => document.fonts.ready);
              await expect(pillBox(page), "the pill shows").toBeVisible({ timeout: 10_000 });
              expect(await midWordBreaks(page), "no mid-word breaks").toEqual([]);
              expect(await documentScrollX(page), "no sideways scroll").toBeLessThanOrEqual(0);
            });
          }
        }
      } else {
        test(`${name}: pinned bar, scrolling words, pill to the end`, async ({ page }) => {
          await openMic(page, cell);
          await expect(page.getByTestId("allow-microphone-screen")).toHaveAttribute("data-bar-fit", "pinned");
          // The Block link ends the words; only the button stays in the bar.
          await expect(page.getByTestId("allow-blocked-link")).toBeHidden();
          await expect(page.getByTestId("allow-blocked-link-scroll")).toBeVisible();
          const box = pillBox(page);
          await expect(box, "the pill shows").toBeVisible();
          const gap = await page.evaluate(() => {
            const bar = document.querySelector('[data-testid="allow-continue"]')!.parentElement!.getBoundingClientRect();
            const pill = document.querySelector('[data-testid="more-below"] button')!.getBoundingClientRect();
            return bar.top - pill.bottom;
          });
          expect(gap, "the pill sits above the bar").toBeGreaterThanOrEqual(11);
          for (let i = 0; i < 8 && (await box.getAttribute("data-shown")) === "true"; i += 1) {
            await box.locator("button").click();
            await page.waitForTimeout(250);
          }
          await expect(box, "gone at the end of the words").toHaveAttribute("data-shown", "false");
          await expect(page.getByTestId("allow-blocked-link-scroll")).toBeInViewport({ ratio: 0.95 });
          await expect(page.getByTestId("allow-continue"), "Allow never left the screen").toBeInViewport({ ratio: 0.99 });
          expect(await documentScrollX(page), "no sideways scroll").toBeLessThanOrEqual(0);
        });
      }
    }
  }
}

async function documentScrollX(page: import("@playwright/test").Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

// Issue 406 follow-up: the page sides are 12px in French and Spanish, so the
// column's negative margins must match there too. Same 20px sides as English,
// no sideways scroll; at 100% the Allow button stays pinned to the bottom.
for (const [width, height] of [[320, 568], [360, 640], [390, 844]] as const) {
  for (const step of [0, 4] as const) {
    for (const lang of ["fr", "es"] as const) {
      const pct = step === 0 ? 100 : 200;
      test(`fr/es column ${width}x${height} ${pct}% ${lang}: same 20px sides, no sideways scroll`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await previewLang(page, lang);
        await page.goto(`${APP}allow-microphone`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        expect(await documentScrollX(page), "no sideways scroll").toBeLessThanOrEqual(0);
        const sides = await page.evaluate(() => {
          const root = document.querySelector('[data-testid="allow-microphone-screen"]')!;
          const cs = getComputedStyle(root);
          return {
            w: root.getBoundingClientRect().width,
            padL: parseFloat(cs.paddingLeft),
            padR: parseFloat(cs.paddingRight),
          };
        });
        expect(sides.w, "the column fills the screen").toBeLessThanOrEqual(width + 0.5);
        expect(sides.padL, "20px on the left").toBeCloseTo(20, 0);
        expect(sides.padR, "20px on the right").toBeCloseTo(20, 0);
        if (step === 0) {
          const m = await page.evaluate(() => {
            const btn = document.querySelector('[data-testid="allow-continue"]')! as HTMLElement;
            const r = btn.parentElement!.getBoundingClientRect();
            const b = btn.getBoundingClientRect();
            const cs = getComputedStyle(btn);
            return {
              bottom: r.bottom,
              view: window.innerHeight,
              btn: b.height,
              btnLeft: b.left,
              btnRight: b.right,
              textW: btn.scrollWidth,
              clientW: btn.clientWidth,
            };
          });
          expect(m.bottom, "Allow sits at the bottom").toBeGreaterThanOrEqual(m.view - 1);
          // French and Spanish wrap to two lines, which is right: at least
          // 64px tall, every word inside the button's normal padding, the
          // whole button on screen. English stays exactly 64px (main 100% test).
          expect(m.btn, "the button is at least 64px tall").toBeGreaterThanOrEqual(63.5);
          expect(m.textW, "no word cut off").toBeLessThanOrEqual(m.clientW + 0.5);
          expect(m.btnLeft, "the button starts on screen").toBeGreaterThanOrEqual(-0.5);
          expect(m.btnRight, "the button ends on screen").toBeLessThanOrEqual(width + 0.5);
          if (width === 360) await page.screenshot({ path: proofPath(`micstep/phone-360x640-100-${lang}.png`) });
        }
      });
    }
  }
}

// Blocked state on the signed phones at 200%: the message and Try again both fit.
for (const vp of [
  { width: 390, height: 844 },
  { width: 360, height: 780 },
] as const) {
  for (const lang of ["en", "fr", "es"] as const) {
    test(`blocked ${vp.width}x${vp.height} 200% ${lang}: message and Try again on screen`, async ({ page }) => {
      await page.setViewportSize(vp);
      await seedSettings(page, { textStep: 4, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await page.goto(`${APP}allow-microphone`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      await page.locator('[data-testid^="allow-blocked-link"]:visible').click();
      const m = await page.evaluate(() => {
        const r = document.querySelector('[data-testid="allow-blocked"]')!.getBoundingClientRect();
        const b = document.querySelector('[data-testid="allow-continue"]')!;
        const br = b.getBoundingClientRect();
        return {
          msgIn: r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5,
          tryAgain: b.textContent,
          btnIn: br.top >= -0.5 && br.bottom <= window.innerHeight + 0.5,
        };
      });
      expect(m.msgIn, "the whole blocked message reads").toBe(true);
      expect(m.tryAgain, "the button offers Try again").toContain({ en: "Try again", fr: "Réessayer", es: "Intentar de nuevo" }[lang]);
      expect(m.btnIn, "Try again is on screen").toBe(true);
    });
  }
}



for (const [width, height, step] of [[390, 844, 0], [320, 568, 4]] as const) {
  test(`404 keyboard focus follows the Block-by-mistake message at ${width}x${height} ${100 + step * 25}%`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    const link = page.getByRole("button", { name: "I pressed Block by mistake" });
    await expect(link).toBeVisible();
    for (let n = 0; n < 20; n++) {
      if (await link.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }
    await expect(link).toBeFocused();
    await page.keyboard.press("Enter");
    const message = page.getByTestId("allow-blocked");
    await expect(message).toContainText("The microphone is blocked.");
    await expect(message).toBeFocused();
    await expect(message).toHaveAttribute("tabindex", "-1");
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("allow-continue")).toHaveText("Try again");
    await expect(page.getByTestId("allow-continue")).toBeFocused();
  });
}
