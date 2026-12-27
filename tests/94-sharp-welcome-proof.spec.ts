import path from "node:path";
import fs from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, seedSettings, waitForHydration } from "./helpers";

// Large-print look, Welcome (design/sharp/SPEC.md): first visit and edit mode at 390x844,
// 360x640, 320x568 and 1180x820, 100% and 200%, normal and high contrast. Each capture also
// records its fit: mid-word breaks, page overflow, Save's lines and size, the closing quote of
// "Say this", and the smallest pressable target. SHARP_LABEL=before (run on origin/main) writes
// the "before" set; the default is "after". SHARP_OUT overrides the folder.
test.use({ returningVisitor: false });

const LABEL = process.env.SHARP_LABEL ?? "after";
const OUT = process.env.SHARP_OUT ?? path.join(__dirname, "..", "proof", "sharp-welcome", LABEL);

const SIZES = [
  { name: "390x844", width: 390, height: 844 },
  { name: "360x640", width: 360, height: 640 },
  { name: "320x568", width: 320, height: 568 },
  { name: "1180x820", width: 1180, height: 820 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0 },
  { pct: 200, textStep: 4 },
] as const;
const CONTRASTS = ["normal", "high"] as const;
const MODES = ["first", "edit"] as const;

type Fit = Awaited<ReturnType<typeof measure>>;

async function measure(page: Page) {
  const breaks = await midWordBreaks(page);
  const rest = await page.evaluate(() => {
    const lines = (el: Element) => {
      const tops = new Set<number>();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n: Node | null;
      while ((n = walker.nextNode())) {
        const r = document.createRange();
        r.selectNodeContents(n);
        for (const rect of Array.from(r.getClientRects())) if (rect.width > 0) tops.add(Math.round(rect.top));
      }
      return tops.size;
    };
    const buttons = Array.from(document.querySelectorAll<HTMLElement>("form button"));
    const save = buttons.find((b) => /^Save/.test(b.textContent?.trim() ?? ""));
    const skip = buttons.find((b) => /Skip for now/.test(b.textContent ?? ""));
    const box = (el?: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      // spill: how far the words and icon reach past the button's own box.
      return { w: Math.round(r.width), h: Math.round(r.height), lines: lines(el), padX: cs.paddingLeft, font: cs.fontSize, spill: el.scrollWidth - el.clientWidth };
    };
    // Does the closing quote share a line with "recorded."?
    const quote = document.querySelector('[data-testid="say-this-quote"]');
    let quoteAlone: boolean | null = null;
    if (quote) {
      const text = quote.textContent ?? "";
      const walker = document.createTreeWalker(quote, NodeFilter.SHOW_TEXT);
      const chars: Array<{ ch: string; top: number }> = [];
      let n: Node | null;
      while ((n = walker.nextNode()))
        for (let i = 0; i < (n.textContent ?? "").length; i += 1) {
          const r = document.createRange();
          r.setStart(n, i);
          r.setEnd(n, i + 1);
          const rect = r.getClientRects()[0];
          if (rect) chars.push({ ch: n.textContent![i], top: Math.round(rect.top) });
        }
      const last = chars[chars.length - 1];
      const dot = chars[chars.length - 2];
      quoteAlone = !!(last && dot && last.top > dot.top + 2);
      void text;
    }
    const targets = Array.from(document.querySelectorAll<HTMLElement>("button, input, a[href]"))
      .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden")
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { name: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || el.tagName).trim().slice(0, 24), h: Math.round(r.height), w: Math.round(r.width) };
      });
    const smallest = targets.reduce((a, b) => (Math.min(b.h, b.w) < Math.min(a.h, a.w) ? b : a), targets[0]);
    const card = document.querySelector("form section:has(input)");
    const cs = card ? getComputedStyle(card) : null;
    return {
      cardInner: card && cs ? Math.round(card.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2 * parseFloat(cs.borderLeftWidth)) : null,
      saveSkipSameRow: save && skip ? Math.abs(save.getBoundingClientRect().top - skip.getBoundingClientRect().top) < 1 : null,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      save: box(save),
      skip: box(skip),
      quoteLines: quote ? lines(quote) : null,
      quoteAlone,
      smallestTarget: smallest,
    };
  });
  return { midWordBreaks: breaks, ...rest };
}

const fits: Record<string, Fit> = {};

test.afterAll(() => {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, "fit.json");
  const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
  fs.writeFileSync(file, JSON.stringify({ ...prev, ...fits }, null, 2) + "\n");
});

for (const mode of MODES)
  for (const size of SIZES)
    for (const step of STEPS)
      for (const contrast of CONTRASTS) {
        const id = `${mode}-${size.name}-${step.pct}-${contrast}`;
        test(`sharp welcome ${LABEL} ${id}`, async ({ page }) => {
          fs.mkdirSync(OUT, { recursive: true });
          await page.setViewportSize({ width: size.width, height: size.height });
          await seedSettings(page, { textStep: step.textStep, contrast });
          await page.goto(mode === "edit" ? "/welcome?mode=edit" : "/welcome");
          await waitForHydration(page);
          if (mode === "edit") {
            await expect(page.getByLabel("Their name")).toBeEnabled();
            await page.getByLabel("Their name").fill("Sarah");
            await page.getByLabel("Their email").fill("sarah@example.com");
            await page.getByLabel("Their name").blur();
          } else {
            await expect(page.getByTestId("welcome-onboarding")).toBeVisible();
          }
          await page.evaluate(() => document.fonts.ready);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          await page.waitForTimeout(200);
          const fit = (fits[id] = await measure(page));
          if (LABEL === "after") {
            expect.soft(fit.midWordBreaks, "no mid-word breaks").toEqual([]);
            expect.soft(fit.overflowX, "no sideways scroll").toBeLessThanOrEqual(0);
            if (fit.save) expect.soft(fit.save.spill, "Save's words stay in its box").toBeLessThanOrEqual(0);
            if (fit.skip) expect.soft(fit.skip.spill, "Skip's words stay in its box").toBeLessThanOrEqual(0);
            if (fit.quoteAlone !== null) expect.soft(fit.quoteAlone, "the closing quote stays with recorded.").toBe(false);
            expect.soft(Math.min(fit.smallestTarget.h, fit.smallestTarget.w), "targets 44px or more").toBeGreaterThanOrEqual(44);
            if (size.width >= 1000 && step.pct === 100 && fit.saveSkipSameRow !== null) expect.soft(fit.saveSkipSameRow, "issue 185").toBe(true);
          }
          await page.screenshot({ path: path.join(OUT, `${id}.png`), fullPage: true });
          // On a phone the Welcome column scrolls inside its own box; a second capture shows the
          // form's end (Save) and "Say this".
          if (size.width < 500 && (await page.getByTestId("say-this-card").count())) {
            await page.getByTestId("say-this-card").scrollIntoViewIfNeeded();
            await page.waitForTimeout(150);
            await page.screenshot({ path: path.join(OUT, `${id}-lower.png`) });
          }
        });
      }
