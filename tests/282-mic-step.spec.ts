import { expect, test } from "./fixtures";
import { APP, midWordBreaks, proofPath, seedSettings, waitForHydration } from "./helpers";

// Mic step (board Missing-C frame 10): top bar with round back, "Step 1 of 2", ? and Aa;
// Literata title "Let me hear the call."; the lead line with bold Allow; the two-paragraph
// privacy notice (#344) above a grey sample of the browser prompt
// (Use your microphone? Block / Allow); the olive "Allow the microphone" button at the bottom
// with the underlined "I pressed Block by mistake" link under it.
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
    // Grey sample of the browser prompt.
    const sample = page.getByTestId("allow-prompt-sample");
    await expect(sample).toBeVisible();
    await expect(sample).toContainText("Use your microphone?");
    await expect(sample).toContainText("Block");
    await expect(sample).toContainText("Allow");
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
    await expect(page.getByTestId("allow-prompt-sample")).toBeVisible();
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

  for (const vp of [{ width: 375, height: 667 }, { width: 360, height: 640 }, { width: 320, height: 568 }] as const) {
    test(`${vp.width}x${vp.height} 100%: short phone, the button follows the text below the notice`, async ({
      page,
    }) => {
      await page.setViewportSize(vp);
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      await page.goto(`${APP}allow-microphone`);
      await waitForHydration(page);
      await page.evaluate(() => document.fonts.ready);
      const m = await page.evaluate(() => {
        const why = document.querySelector('[data-testid="allow-notice-why"]')!.getBoundingClientRect();
        const sample = document.querySelector('[data-testid="allow-prompt-sample"]')!.getBoundingClientRect();
        const btn = document.querySelector('[data-testid="allow-continue"]')!.getBoundingClientRect();
        return { whyBottom: why.bottom, btnTop: btn.top, btnHeight: btn.height, gap: btn.top - sample.bottom };
      });
      expect(m.btnTop, "the button sits below the notice").toBeGreaterThanOrEqual(m.whyBottom - 0.5);
      expect(m.btnHeight, "the button is 64px tall").toBeGreaterThanOrEqual(63.5);
      // 16px content gap plus the 24px action padding above the button.
      expect(m.gap, "24px gap above the button").toBeGreaterThanOrEqual(39.5);
    });
  }

  for (const vp of [
    { width: 390, height: 844 },
    { width: 360, height: 780 },
    { width: 320, height: 568 },
  ])
    for (const step of [3, 4] as const) {
      const pct = step === 3 ? 175 : 200;
      test(`${vp.width}x${vp.height} ${pct}%: no mid-word breaks, nothing clipped, button below the content`, async ({ page }) => {
        await page.setViewportSize(vp);
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(`${APP}allow-microphone`);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate(() => {
          const btn = document.querySelector('[data-testid="allow-continue"]')!;
          const note = document.querySelector('[data-testid="allow-quiet-note"]')!;
          const sample = document.querySelector('[data-testid="allow-prompt-sample"]')!;
          const title = document.querySelector("h1")!;
          const br = btn.getBoundingClientRect();
          const nr = note.getBoundingClientRect();
          const sr = sample.getBoundingClientRect();
          const tr = title.getBoundingClientRect();
          return {
            overlapSample: br.top < sr.bottom - 0.5 && br.bottom > sr.top + 0.5,
            overlapNote: br.top < nr.bottom - 0.5 && br.bottom > nr.top + 0.5,
            titleIn: tr.top >= -0.5 && tr.left >= -0.5 && tr.right <= window.innerWidth + 0.5,
            btnIn: br.left >= -0.5 && br.right <= window.innerWidth + 0.5,
            scrollX: document.documentElement.scrollWidth - window.innerWidth,
            btnTop: br.top,
            noteBottom: nr.bottom,
          };
        });
        expect(m.overlapSample, "the button does not cover the prompt sample").toBe(false);
        expect(m.overlapNote, "the button does not cover the muted line").toBe(false);
        expect(m.titleIn, "the title is inside the screen width").toBe(true);
        expect(m.btnIn, "the button is inside the screen width").toBe(true);
        expect(m.scrollX, "no sideways scroll").toBe(0);
        expect(m.btnTop, "the button sits below the content").toBeGreaterThanOrEqual(m.noteBottom - 0.5);
        expect(await midWordBreaks(page), "no mid-word breaks").toEqual([]);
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
