import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";

// Issue 467: on the empty My calls page the three steps scrolled in a box of their own, and nothing
// said that step 3, "Hang up on STOP", was below. At every size: every word shows, or the pill does.

const SIZES = [[320, 568], [360, 640], [360, 780], [375, 667], [390, 844], [430, 932], [560, 800], [667, 375], [844, 390], [768, 1024], [1151, 691], [1366, 768]] as const;

async function openEmpty(page: Page, lang: string, person: boolean, contrast: "normal" | "high" = "normal") {
  await seedSettings(page, { textStep: 0, contrast });
  if (lang !== "en") await previewLang(page, lang as "fr" | "es");
  await page.goto(`${APP}my-calls`);
  await waitForHydration(page);
  if (person) {
    await page.evaluate(() =>
      (window as unknown as { __myCallHelperDb: { setHelper(h: object): Promise<void> } }).__myCallHelperDb.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "" }),
    );
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("helper-line")).toBeVisible();
  }
  await expect(page.getByTestId("empty-step-stop")).toBeAttached();
}

const size = async (page: Page, width: number, height: number, step: number) => {
  await page.setViewportSize({ width, height });
  await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
  await page.waitForTimeout(120);
};

const read = (page: Page) =>
  page.evaluate(() => {
    const list = document.querySelector<HTMLElement>('[data-testid="call-list"]')!;
    const box = list.getBoundingClientRect();
    const start = document.querySelector('[data-testid="start-card"] button')!.getBoundingClientRect();
    const frame = document.querySelector<HTMLElement>('[data-testid="more-below"][data-shown="true"]');
    const p = frame && getComputedStyle(frame).visibility === "visible" ? frame.querySelector("button")!.getBoundingClientRect() : null;
    const ends: number[] = [];
    const walk = document.createTreeWalker(list, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement!.closest(".visually-hidden")) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 2) ends.push(r.bottom);
    }
    const hits = (r: DOMRect) => !!p && r.left < p.right && r.right > p.left && r.top < p.bottom - 0.5 && r.bottom > p.top + 0.5;
    const link = document.createRange();
    link.selectNodeContents(document.querySelector('[data-testid="try-sample-call"]')!);
    return {
      hidden: Math.round(Math.max(...ends) - box.bottom),
      pill: !!p,
      wait: frame?.dataset.place === "wait",
      lines: [...new Set(ends.filter((y) => y <= (p ? p.top : box.bottom) + 1).map(Math.round))].length,
      onStart: hits(start),
      onLink: hits(link.getBoundingClientRect()),
      startWhole: start.top >= 0 && start.bottom <= innerHeight && start.left >= 0 && start.right <= innerWidth,
      startClear: start.top > box.top ? start.top - (box.bottom - 4) : 12, // the box reaches 4px past the list for focus rings
      sideways: document.documentElement.scrollWidth - innerWidth,
      pageScrolls: document.documentElement.scrollHeight - innerHeight,
    };
  });

for (const lang of ["en", "fr", "es"])
  for (const person of [false, true])
    test(`empty My calls: every word or the pill, ${lang}, ${person ? "a person saved" : "nobody saved"}`, async ({ page }) => {
      test.setTimeout(120_000);
      await openEmpty(page, lang, person);
      let pills = 0;
      for (const [width, height] of SIZES)
        for (const step of [0, 1, 2, 3, 4]) {
          await size(page, width, height, step);
          await page.getByTestId("call-list").evaluate((el) => (el.scrollTop = 0));
          await page.waitForTimeout(60);
          const cell = `${lang} ${width}x${height} ${100 + step * 25}%`;
          const m = await read(page);
          pills += m.pill ? 1 : 0;
          if (m.hidden > 1) expect.soft(m.pill || m.wait, `${cell}: ${m.hidden}px of words hidden`).toBe(true);
          // The last 24px of the list are faded: words there are not in full view.
          else if (m.hidden < -24) expect.soft(m.pill, `${cell}: nothing hidden, no pill`).toBe(false);
          if (m.pill) expect.soft(m.lines, `${cell}: lines above the pill`).toBeGreaterThanOrEqual(lang === "es" && width === 667 ? 1 : 3); // issue 432: Spanish sideways, before it goes live
          expect.soft([m.onStart, m.onLink], `${cell}: the pill is on Start or the link`).toEqual([false, false]);
          expect.soft(m.startWhole, `${cell}: Start listening is whole`).toBe(true);
          expect.soft(Math.abs(m.startClear - 12), `${cell}: the list ends 12px above it`).toBeLessThanOrEqual(1);
          expect.soft(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
          expect.soft(m.pageScrolls, `${cell}: the page itself stays put`).toBeLessThanOrEqual(1);
          await page.getByTestId("call-list").evaluate((el) => (el.scrollTop = el.scrollHeight));
          await page.waitForTimeout(60);
          let end = await read(page);
          // The pill follows the scroll a moment later, longer on a busy machine.
          for (let i = 0; i < 20 && end.pill; i += 1) {
            await page.waitForTimeout(50);
            end = await read(page);
          }
          expect.soft([end.hidden > 1, end.pill], `${cell}: at the end every word shows and the pill goes`).toEqual([false, false]);
        }
      expect(pills).toBeGreaterThan(0);
    });

test("pressing the pill walks down to step 3 and the sample link", async ({ page }) => {
  await openEmpty(page, "en", false);
  await size(page, 320, 568, 2);
  const pill = page.locator('[data-testid="more-below"][data-shown="true"] button');
  for (let i = 0; i < 6 && (await pill.count()); i += 1) {
    await pill.click();
    await page.waitForTimeout(400);
  }
  await expect(page.getByTestId("try-sample-call")).toBeInViewport({ ratio: 0.99 });
  await expect(pill).toHaveCount(0);
});

// For the designer: EMPTY_SHOTS=<folder>.
test("pictures", async ({ page }) => {
  const dir = process.env.EMPTY_SHOTS;
  test.skip(!dir, "only when asked for");
  test.setTimeout(120_000);
  mkdirSync(dir!, { recursive: true });
  await openEmpty(page, "en", false);
  for (const [w, h, step] of [[360, 640, 0], [390, 844, 0], [320, 568, 2], [360, 640, 2], [375, 667, 2], [320, 568, 4], [390, 844, 4], [844, 390, 2]] as const) {
    await size(page, w, h, step);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/empty-${w}x${h}-${100 + step * 25}.png` });
  }
});
