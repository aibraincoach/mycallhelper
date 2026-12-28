import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 472 (designer on PR 471): on My calls no text gets smaller when the person makes text bigger.

const SIZES = [[320, 568], [360, 640], [390, 844], [430, 932], [560, 800], [844, 390], [768, 1024], [1366, 768]] as const;
type Kind = "empty" | "calls";

async function open(page: Page, kind: Kind, lang: string) {
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  if (lang !== "en") await previewLang(page, lang as "fr" | "es");
  await page.goto(`${APP}my-calls`);
  await waitForHydration(page);
  if (kind === "calls") {
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: object): Promise<void>; setHelper(h: object): Promise<void> } }).__myCallHelperDb;
      const at = new Date(Date.now() - 3_600_000).toISOString();
      for (const [id, title] of [["s-1", "Kevin from the phone company"], ["s-2", "Pharmacy"]])
        await db.putCall({ id, title, startTime: at, length: 60, about: [], notes: ["First note."], fullText: "Hello there.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false, summaryFailed: false });
      await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "" });
    });
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-row").first()).toBeVisible();
  } else await expect(page.getByTestId("empty-step-stop")).toBeAttached();
}

const set = async (page: Page, width: number, height: number, step: number) => {
  await page.setViewportSize({ width, height });
  await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
  await page.waitForTimeout(80);
};

const read = (page: Page) =>
  page.evaluate(() => {
    const px = (el: Element) => parseFloat(getComputedStyle(el).fontSize);
    const texts = [...document.querySelectorAll<HTMLElement>('header *, [data-testid="my-calls-screen"] *')]
      .filter((el) => el.getClientRects().length && !el.closest('.visually-hidden, [data-testid="more-below"]') && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))
      .map((el) => [`${el.tagName} ${el.textContent!.trim().slice(0, 40)}`, px(el)] as [string, number]);
    const button = document.querySelector<HTMLElement>('[data-testid="start-card"] button')!;
    const icon = button.querySelector("svg")!.getBoundingClientRect();
    const node = button.querySelector("span")!.firstChild!;
    const range = document.createRange();
    range.selectNodeContents(node);
    const words = range.getBoundingClientRect();
    const split: string[] = [];
    for (const w of node.textContent!.matchAll(/\S+/g)) {
      range.setStart(node, w.index!);
      range.setEnd(node, w.index! + w[0].length);
      if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) split.push(w[0]);
    }
    const b = button.getBoundingClientRect();
    const css = getComputedStyle(button);
    const link = document.querySelector('[data-testid="try-sample-call"]');
    return {
      texts,
      start: px(button),
      link: link ? px(link) : null,
      icon: icon.width / px(button),
      gap: parseFloat(css.columnGap) / px(button),
      // On one line the label starts right after the gap; on two its box takes the width that is left.
      shownGap: words.height < 1.5 * parseFloat(css.lineHeight) ? (words.left - icon.right) / px(button) : null,
      offCentre: Math.abs((icon.top + icon.bottom) / 2 - (words.top + words.bottom) / 2),
      beside: icon.right <= words.left && icon.top < words.bottom && icon.bottom > words.top,
      split,
      height: b.height,
      sides: [parseFloat(css.paddingLeft), parseFloat(css.paddingRight)],
      inside: words.left >= b.left && words.right <= b.right && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
      sideways: document.documentElement.scrollWidth - innerWidth,
    };
  });

for (const lang of ["en", "fr", "es"])
  for (const kind of ["empty", "calls"] as const)
    test(`My calls ${kind}, ${lang}: no text gets smaller from one step to the next`, async ({ page }) => {
      test.setTimeout(90_000);
      await open(page, kind, lang);
      for (const [width, height] of SIZES) {
        let before = new Map<string, number>();
        for (const step of [0, 1, 2, 3, 4]) {
          await set(page, width, height, step);
          const m = await read(page);
          const cell = `${kind} ${lang} ${width}x${height} ${100 + step * 25}%`;
          expect(m.texts.length).toBeGreaterThan(4);
          const smaller = m.texts.filter(([k, v]) => v < (before.get(k) ?? 0) - 0.1).map(([k, v]) => `${k}: ${before.get(k)} to ${v}`);
          expect.soft(smaller, `${cell}: smaller than one step before`).toEqual([]);
          before = new Map(m.texts);
          const scale = 1 + step * 0.25;
          expect.soft(m.start, `${cell}: Start listening`).toBeCloseTo(Math.min((width < 500 ? 27 : 22) * scale, 32), 1);
          if (m.link !== null) expect.soft(m.link, `${cell}: Try a sample call`).toBeCloseTo(Math.min(22 * scale, 28), 1);
          expect.soft(m.icon, `${cell}: the icon is 0.9em`).toBeCloseTo(0.9, 1);
          expect.soft(m.gap, `${cell}: the gap is 0.4em`).toBeCloseTo(0.4, 2);
          if (m.shownGap !== null) expect.soft(m.shownGap, `${cell}: the gap as drawn`).toBeCloseTo(0.4, 1);
          expect.soft(m.offCentre, `${cell}: the icon is centred on the label's lines`).toBeLessThanOrEqual(1.5);
          expect.soft(m.beside, `${cell}: the icon is left of the label`).toBe(true);
          expect.soft(m.split, `${cell}: words broken in the label`).toEqual([]);
          expect.soft(m.height, `${cell}: button height`).toBeGreaterThanOrEqual(56);
          expect.soft(m.sides, `${cell}: button padding`).toEqual([24, 24]);
          expect.soft(m.inside, `${cell}: label in the button, button on screen`).toBe(true);
          expect.soft(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
        }
      }
    });

// For the designer: SIZE_SHOTS=<folder>.
for (const kind of ["empty", "calls"] as const)
  test(`pictures, ${kind}`, async ({ page }) => {
    const dir = process.env.SIZE_SHOTS;
    test.skip(!dir, "only when asked for");
    mkdirSync(dir!, { recursive: true });
    await open(page, kind, "en");
    for (const [w, h, step] of [[360, 640, 0], [360, 640, 2], [360, 640, 4], [320, 568, 4], [844, 390, 2], [1366, 768, 0], [1366, 768, 4]] as const) {
      await set(page, w, h, step);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/${kind}-${w}x${h}-${100 + step * 25}.png` });
    }
  });
