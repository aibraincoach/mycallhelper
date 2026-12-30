import path from "node:path";
import fs from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, seedSettings, waitForHydration } from "./helpers";

// Large-print look, Welcome (design/sharp/SPEC.md): first visit and edit mode at 390x844,
// 360x640, 320x568 and 1180x820, 100% and 200%, normal and high contrast. Each capture also
// records its fit: mid-word breaks, page overflow, Save's lines and size, and the smallest
// pressable target. SHARP_LABEL=before (run on origin/main) writes the "before" set; the
// default is "after". SHARP_OUT overrides the folder.
// Issue 236 (44e50a6e) took the "Say this" card and its closing quote off Welcome, so this
// proof no longer checks that quote or scrolls to that card.
// 2f16bfd6 replaced "Skip for now" on the person form with "Not now" under Save, so the
// issue 185 same-row check and Skip's spill check have nothing left to measure.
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
    const save = buttons.find(
      (b) => b.getClientRects().length > 0 && getComputedStyle(b).visibility !== "hidden" && /^Save/.test(b.textContent?.trim() ?? ""),
    );
    const box = (el?: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      // spill: how far the words and icon reach past the button's own box.
      return { w: Math.round(r.width), h: Math.round(r.height), lines: lines(el), padX: cs.paddingLeft, font: cs.fontSize, spill: el.scrollWidth - el.clientWidth };
    };
    const targets = Array.from(document.querySelectorAll<HTMLElement>("button, input, a[href]"))
      .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden")
      .map((el) => {
        const r = el.getBoundingClientRect();
        const after = getComputedStyle(el,"::after");
        const w = Math.max(r.width, parseFloat(after.width)||0);
        const h = Math.max(r.height, parseFloat(after.height)||0);
        return { name: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || el.tagName).trim().slice(0, 24), h: Math.round(h), w: Math.round(w) };
      });
    const smallest = targets.reduce((a, b) => (Math.min(b.h, b.w) < Math.min(a.h, a.w) ? b : a), targets[0]);
    const card = document.querySelector("form section:has(input)");
    const cs = card ? getComputedStyle(card) : null;
    return {
      cardInner: card && cs ? Math.round(card.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 2 * parseFloat(cs.borderLeftWidth)) : null,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      save: box(save),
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
            await expect(page.getByTestId("front-page")).toBeVisible();
          }
          await page.evaluate(() => document.fonts.ready);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          await page.waitForTimeout(200);
          const fit = (fits[id] = await measure(page));
          if (LABEL === "after") {
            expect.soft(fit.midWordBreaks, "no mid-word breaks").toEqual([]);
            expect.soft(fit.overflowX, "no sideways scroll").toBeLessThanOrEqual(0);
            // First visit is onboarding and has no Save. Edit mode is the person form: Save must be there.
            if (mode === "edit") {
              expect.soft(fit.save, "Save is on the person form").not.toBeNull();
              expect.soft(fit.save?.spill ?? 1, "Save's words stay in its box").toBeLessThanOrEqual(0);
            }
            // Inline links may wrap into multiple regions; validate each line's actual expanded hit area.
            for (const target of await page.locator('[data-v5-button]:visible,input:visible,[data-testid="text-size-trigger"]').all()) {
              const box=(await target.boundingBox())!;
              expect.soft(Math.min(box.width,box.height), await target.getAttribute("data-testid") ?? "control").toBeGreaterThanOrEqual(44);
            }
            for (const link of await page.locator('[data-testid="front-lost-money"] a:visible').all()) {
              await link.scrollIntoViewIfNeeded();
              await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
              const spans=await link.evaluate(el=>[...el.getClientRects()].map(r=>({x:r.x+r.width/2,y:r.y+r.height/2})));
              for(const point of spans) {
                const hit=await link.evaluate((el,p)=>document.elementFromPoint(p.x,p.y)===el||el.contains(document.elementFromPoint(p.x,p.y)),point);
                expect.soft(hit,"visible link receives pointer").toBe(true);
              }
            }
          }
          await page.screenshot({ path: path.join(OUT, `${id}.png`), fullPage: true });
        });
      }
