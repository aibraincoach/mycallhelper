import { expect, test } from "./fixtures";
import { APP, midWordBreaks, proofPath, seedSettings, waitForHydration } from "./helpers";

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
      "The sound and words of your call are sent over the internet to OpenAI and Fireworks, so I can write notes and check for scams. I don't keep a recording.",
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

  // PR #406 correction 4: at 360x640 and 100% the screen fits with no scroll.
  test("360x640 100%: everything fits with the button on screen, no page scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.goto(`${APP}allow-microphone`);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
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

  // PR #406: at 175%+ the drawing hides and the bar stays pinned, so the long notice
  // scrolls above it; no words are hidden or cut off.
  for (const vp of [
    { width: 390, height: 844 },
    { width: 360, height: 780 },
    { width: 320, height: 568 },
  ])
    for (const step of [3, 4] as const) {
      const pct = step === 3 ? 175 : 200;
      test(`${vp.width}x${vp.height} ${pct}%: drawing hidden, bar pinned, nothing clipped`, async ({ page }) => {
        await page.setViewportSize(vp);
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(`${APP}allow-microphone`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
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
        if (vp.width === 320 && step === 4) {
          await page.screenshot({ path: proofPath("micstep/phone-320x568-200.png") });
        }
      });
    }
});

test("back button: /my-calls when a call is saved, / when none", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.goto(`${APP}allow-microphone`);
  await waitForHydration(page);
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


// Designer Q17 proposal audit: in the proposal cells the title, lead and notice all
// scroll together, the Block link comes at the end of those words, and only the button
// stays pinned. Every cell: three notice lines show before scrolling, the whole notice
// is reachable, and the Block link is seen or reached. Fails honestly where it does.
const PROPOSAL_CELLS: ReadonlyArray<{ w: number; h: number; steps: readonly number[] }> = [
  { w: 390, h: 844, steps: [2, 3, 4] },
  { w: 360, h: 780, steps: [2, 3, 4] },
  { w: 360, h: 640, steps: [1, 2, 3, 4] },
  { w: 320, h: 568, steps: [1, 2, 3, 4] },
];

function isProposalCell(w: number, h: number, step: number): boolean {
  if (w >= 500) return false;
  if (step === 3 || step === 4) return true;
  if (step === 2) return h < 700;
  if (step === 1) return h < 600;
  return false;
}

for (const c of PROPOSAL_CELLS) {
  for (const step of c.steps) {
    const pct = [100, 125, 150, 175, 200][step];
    const proposal = isProposalCell(c.w, c.h, step);
    test(`${c.w}x${c.h} ${pct}%: notice readable and Block link reachable`, async ({ page }) => {
      await page.setViewportSize({ width: c.w, height: c.h });
      await seedSettings(page, { textStep: step, contrast: "normal" });
      await page.goto(`${APP}allow-microphone`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      // At least three notice lines are visible before scrolling.
      const before = await page.evaluate(() => {
        const notice = document.querySelector('[data-testid="allow-notice"]')!;
        const scroller = document.querySelector('[data-testid="allow-scroll"]')!;
        const nr = notice.getBoundingClientRect();
        const sr = scroller.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(notice.querySelector("p")!).lineHeight);
        const vis = Math.max(0, Math.min(nr.bottom, sr.bottom, window.innerHeight) - Math.max(nr.top, sr.top, 0));
        return { lines: vis / lh, titleTop: document.querySelector("h1")!.getBoundingClientRect().top };
      });
      expect(before.lines, "at least three notice lines visible before scrolling").toBeGreaterThanOrEqual(2.95);
      // The whole notice and the Block link are reachable by scrolling.
      const linkId = proposal ? "allow-blocked-link-scroll" : "allow-blocked-link";
      const after = await page.evaluate((id: string) => {
        const notice = document.querySelector('[data-testid="allow-notice"]')!;
        const scroller = document.querySelector('[data-testid="allow-scroll"]')!;
        scroller.scrollTop = scroller.scrollHeight;
        const nr = notice.getBoundingClientRect();
        const sr = scroller.getBoundingClientRect();
        const lr = document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
        return {
          noticeHidden: nr.bottom - Math.min(sr.bottom, window.innerHeight),
          linkSeen: lr.top >= -0.5 && lr.bottom <= window.innerHeight + 0.5,
          titleTop: document.querySelector("h1")!.getBoundingClientRect().top,
        };
      }, linkId);
      expect(after.noticeHidden, "the whole notice is reachable by scrolling").toBeLessThanOrEqual(1);
      expect(after.linkSeen, "the Block link is reached by scrolling").toBe(true);
      // The title sticks in sticky cells and scrolls away with the rest in proposal cells.
      if (proposal) {
        expect(after.titleTop, "the title scrolls away with the rest").toBeLessThan(before.titleTop - 0.5);
      } else {
        expect(after.titleTop, "the title stays fixed").toBeGreaterThanOrEqual(-0.5);
      }
      // The pinned bar keeps only the button in proposal cells.
      if (proposal) {
        await expect(page.getByTestId("allow-blocked-link")).toBeHidden();
        await expect(page.getByTestId("allow-blocked-link-scroll")).toBeVisible();
      } else {
        await expect(page.getByTestId("allow-blocked-link")).toBeVisible();
        await expect(page.getByTestId("allow-blocked-link-scroll")).toBeHidden();
      }
      // Designer Q17 addition: the 48px fade shows in proposal cells and hides
      // once scrolled to the end; it never shows elsewhere.
      const fade = page.getByTestId("allow-scroll-fade");
      if (proposal) {
        await expect(fade).toBeVisible();
        const h = await fade.evaluate((el) => el.getBoundingClientRect().height);
        expect(h, "the fade is 48px tall").toBeCloseTo(48, 0);
        expect(await fade.evaluate((el) => getComputedStyle(el).opacity), "fade shown before scrolling").toBe("1");
        await page.getByTestId("allow-scroll").evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        await expect(fade).toHaveAttribute("data-hidden", "true", { timeout: 5_000 });
        expect(await fade.evaluate((el) => getComputedStyle(el).opacity), "fade hidden at the end").toBe("0");
      } else {
        await expect(fade).toBeHidden();
      }
    });
  }
}
