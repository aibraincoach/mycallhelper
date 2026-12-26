import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, sayPartial } from "./listening-script";

// Issue 465, the designer's ruling on issue 250. The live words take room from the cards, so on
// every card at every size: no card word is hidden without the pill, at least three lines of it show
// above the pill while the strip is pinned, the pill is never on the strip, and the newest words show.

type Lang = "en" | "fr" | "es";
const SIZES = [[320, 568], [360, 640], [360, 780], [375, 667], [390, 844], [430, 932], [667, 375], [844, 390], [768, 1024], [1151, 691], [1366, 480], [1366, 768]] as const;
const CARDS = ["calm", "say this", "say this, problem", "quiet", "problem", "careful", "careful, not hearing"] as const;

async function openCard(page: Page, card: string, lang: Lang = "en", contrast: "normal" | "high" = "normal") {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSettings(page, { textStep: 0, contrast });
  if (lang !== "en") await previewLang(page, lang);
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder: card.startsWith("say this") });
  await say(page, SAMPLE_LINES[0]);
  if (card.startsWith("careful")) {
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
  }
  await expect(page.getByTestId("note").first()).toBeAttached({ timeout: 10_000 });
  await page.evaluate((c) => {
    const script = (window as unknown as { __myCallHelperScript: { hearing(s: string): void; problem(k: string): void } }).__myCallHelperScript;
    if (c === "quiet") script.hearing("quiet");
    else if (c === "problem" || c === "say this, problem" || c.endsWith("not hearing")) script.problem("d");
  }, card);
  await sayPartial(page, "As a loyal customer you get a fifty dollar credit and I need you to confirm your full name and home address right now");
}

const read = (page: Page) =>
  page.evaluate(async () => {
    const q = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)].find((el) => el.getClientRects().length);
    const root = q('[data-testid="listening"]')!;
    const box = q("[data-listening-body]")!;
    box.scrollTop = 0;
    window.scrollTo(0, 0);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const strips = [...document.querySelectorAll<HTMLElement>(".said-now")].filter((el) => el.getClientRects().length);
    const strip = strips[0];
    const s = strip.getBoundingClientRect();
    const view = strip.querySelector<HTMLElement>(".said-now-view")!;
    const words = strip.querySelector<HTMLElement>(".said-now-words")!;
    const card = q(".v4-say-stack") ?? q(".v4-warn")!;
    const pinned = strip.dataset.place === "bar";
    const unpinned = root.dataset.barFit === "unpinned";
    const bar = q('[data-testid="listen-bar"]')?.getBoundingClientRect();
    const edge = unpinned ? innerHeight : pinned ? s.top : (bar?.top ?? innerHeight);
    const pill = q('[data-testid="more-below"][data-shown="true"] button');
    const p = pill && getComputedStyle(pill.parentElement!).visibility === "visible" ? pill.getBoundingClientRect() : null;
    const lines: number[] = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.parentElement!.closest(".visually-hidden, .said-now")) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 1) lines.push(r.bottom);
    }
    const end = Math.max(...lines, ...[...card.querySelectorAll("button")].map((b) => b.getBoundingClientRect().bottom));
    const area = box.getBoundingClientRect().top;
    const above = [...new Set(lines.filter((y) => y > area && y <= edge + 1).map(Math.round))].sort((a, b) => a - b).filter((y, i, all) => !i || y - all[i - 1] > 8).length;
    // The cards' column: on wide screens "I can't hear the call" is narrower than it.
    const c = q('[data-testid="advice"]')!.getBoundingClientRect();
    // The designer: the space kept under short cards gives up what it doesn't use, and never more.
    const shape = q(".v4-card") ?? card;
    const css = getComputedStyle(shape);
    const inner = shape.getBoundingClientRect().bottom - parseFloat(css.paddingBottom) - parseFloat(css.borderBottomWidth);
    const spare = shape.contains(card) || card.contains(shape) ? inner - Math.max(...[...shape.querySelectorAll<HTMLElement>("*")].filter((el) => !el.closest(".said-now") && el.getClientRects().length).map((el) => el.getBoundingClientRect().bottom)) : 0;
    const beside = q('[data-testid="notes"]')!.getBoundingClientRect().left > shape.getBoundingClientRect().right - 1;
    return {
      spare: Math.round(spare),
      noteCut: beside
        ? 0
        : (() => {
            const note = [...document.querySelectorAll('[data-testid="note"]')].pop()!;
            const [n, own] = [note.getBoundingClientRect(), note.closest('[data-testid="note-scroll"]')!.getBoundingClientRect()];
            return Math.round(Math.max(n.bottom - edge, own.top - n.top));
          })(),
      waits: !!q('[data-testid="more-below"][data-place="wait"]'),
      count: strips.length,
      strip: root.dataset.strip,
      fit: root.dataset.barFit,
      pinned,
      hidden: Math.round(end - edge),
      pill: !!q('[data-testid="more-below"][data-shown="true"]'),
      onStrip: !!p && pinned && p.bottom > s.top + 0.5,
      above,
      newest: Math.abs(words.getBoundingClientRect().bottom - view.getBoundingClientRect().bottom) <= 1,
      onScreen: !pinned || (s.bottom <= (bar?.top ?? innerHeight) + 1 && s.top >= 0),
      sides: matchMedia("(min-width: 1000px) and (max-height: 699.98px)").matches ? 0 : Math.max(Math.abs(s.left - c.left), Math.abs(s.right - c.right)),
      stop: [...document.querySelectorAll('[data-testid="stop-listening"]')].some((b) => { const r = b.getBoundingClientRect(); return r.width > 2 && r.top >= 0 && r.bottom <= innerHeight + 1; }),
      sideways: document.documentElement.scrollWidth - innerWidth,
    };
  });

for (const lang of ["en", "fr", "es"] as const)
  for (const card of CARDS)
    test(`the live words leave the card its room: ${card}, ${lang}`, async ({ page }) => {
      test.setTimeout(120_000);
      await openCard(page, card, lang);
      const table: string[] = [];
      const waiting: string[] = [];
      for (const [width, height] of SIZES)
        for (const step of lang === "en" ? [0, 1, 2, 3, 4] : [0, 2, 4]) {
          await page.setViewportSize({ width, height });
          await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
          await page.waitForTimeout(120);
          const cell = `${card} ${lang} ${width}x${height} ${100 + step * 25}%`;
          const m = await read(page);
          table.push(`${width}x${height}@${100 + step * 25}:${m.strip}/${m.fit}/${m.above}`);
          expect.soft(m.count, `${cell}: one strip`).toBe(1);
          expect.soft(m.newest, `${cell}: the newest words show`).toBe(true);
          expect.soft(m.onScreen, `${cell}: the pinned strip is on screen, clear of the bar`).toBe(true);
          expect.soft(m.sides, `${cell}: as wide as the cards' column`).toBeLessThanOrEqual(1);
          expect.soft(m.onStrip, `${cell}: the pill is on the strip`).toBe(false);
          if (m.hidden > 1) expect.soft(m.pill, `${cell}: ${m.hidden}px of the card hidden`).toBe(true);
          if (m.hidden > 1 && m.pinned) expect.soft(m.above, `${cell}: card lines above the strip`).toBeGreaterThanOrEqual(3);
          if (card === "calm" || card === "say this") expect.soft(m.stop, `${cell}: Stop is on screen`).toBe(true);
          expect.soft(m.sideways, `${cell}: no sideways scroll`).toBeLessThanOrEqual(0);
          expect.soft(m.spare, `${cell}: the card is never shorter than its words`).toBeGreaterThanOrEqual(-1);
          // Designer: the newest note shows in full above the strip. Where it can't, the pill says so.
          if (m.noteCut > 1) expect.soft(m.pill, `${cell}: ${m.noteCut}px of the newest note hidden`).toBe(true);
          if (m.noteCut > 1 && m.waits) waiting.push(`${width}x${height}@${100 + step * 25}`);
          if (m.pinned && m.noteCut > 0) expect.soft(m.spare, `${cell}: ${m.noteCut}px of the newest note hidden while the card keeps empty space`).toBeLessThanOrEqual(1);
        }
      console.log(`465 ${card} ${lang}`, table.join(" "));
      // Over a cut button the pill waits where it would lie on the card's words (issue 461).
      if (waiting.length) console.log(`465 waits ${card} ${lang}`, waiting.join(" "));
    });

for (const lang of ["en", "fr", "es"] as const)
  test(`before the first word, the quiet line shows whole: ${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (lang !== "en") await previewLang(page, lang);
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    for (const [width, height] of SIZES)
      for (const step of [0, 2, 4]) {
        await page.setViewportSize({ width, height });
        await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
        await page.waitForTimeout(120);
        const over = await page.evaluate(() => {
          const view = [...document.querySelectorAll<HTMLElement>(".said-now-view")].find((v) => v.clientHeight)!;
          return view.querySelector("p")!.offsetHeight - view.clientHeight;
        });
        expect.soft(over, `${lang} ${width}x${height} ${100 + step * 25}%`).toBeLessThanOrEqual(1);
      }
  });

for (const level of ["calm", "careful"] as const)
  test(`${level}, 100%: the newest note is wholly in view above the live words`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    if (level === "careful") {
      await say(page, SAMPLE_LINES[1]);
      await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    }
    await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10_000 });
    for (const [width, height] of [[390, 844], [412, 915], [768, 1024], [1180, 820], [1280, 800], [1366, 768], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(250);
      const room = await page.evaluate(() => document.querySelector('[data-testid="live-strip"]')!.getBoundingClientRect().top - [...document.querySelectorAll('[data-testid="note"]')].pop()!.getBoundingClientRect().bottom);
      expect.soft(room, `${level} ${width}x${height}: room under the newest note`).toBeGreaterThanOrEqual(0);
    }
  });

// Sizes with a bottom bar where a card and the newest note both fit; the list scrolls itself for the rest.
for (const state of ["calm", "careful", "quiet", "problem"] as const)
  test(`${state}, 100%: the newest of one to six notes stays wholly in view`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    let n = 0;
    await routeChecks(page, () => {
      n++;
      const notes = Array.from({ length: n }, (_, i) => `Note number ${i + 1} says the caller wants me to do it.`);
      return state === "careful" && n > 1
        ? { level: "careful", notes, reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }] }
        : { level: "ok", notes };
    });
    await openScripted(page, { helper: SARAH });
    for (let k = 1; k <= 6; k++) {
      await say(page, `${SAMPLE_LINES[1]} This is line number ${k}.`);
      await expect.poll(() => n).toBeGreaterThanOrEqual(k);
      if (k === 1 && (state === "quiet" || state === "problem"))
        await page.evaluate((s) => {
          const script = (window as unknown as { __myCallHelperScript: { hearing(s: string): void; problem(k: string): void } }).__myCallHelperScript;
          if (s === "quiet") script.hearing("quiet");
          else script.problem("d");
        }, state);
      if (state !== "calm" && !(state === "careful" && k === 1)) await expect(page.getByTestId({ careful: "status-careful", quiet: "status-quiet", problem: "problem-d" }[state])).toBeVisible();
      await expect(page.getByTestId("note").first()).toBeAttached({ timeout: 10_000 });
      for (const [width, height] of [[390, 844], [360, 780], [820, 1180], [1180, 740], [1366, 768]]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(200);
        const room = await page.evaluate(() => {
          const note = [...document.querySelectorAll('[data-testid="note"]')].pop();
          return note ? document.querySelector('[data-testid="live-strip"]')!.getBoundingClientRect().top - note.getBoundingClientRect().bottom : null;
        });
        expect.soft(room, `${state} ${width}x${height}, line ${k}`).not.toBeNull();
        expect.soft(room ?? 0, `${state} ${width}x${height}, line ${k}: room under the newest note`).toBeGreaterThanOrEqual(-0.5);
      }
    }
  });

test("not listening: the last words stay, muted; notes and words come back with the sound", async ({ page }) => {
  await openCard(page, "calm");
  const strip = page.getByTestId("live-strip");
  await say(page, "I need you to confirm your address.");
  await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("c"));
  await expect(strip).toContainText("confirm your address.");
  await expect(strip).not.toContainText("Words will show here");
  await expect(strip.getByTestId("live-finished")).toHaveCSS("color", "rgb(74, 75, 70)");
});

// For the designer: LIVE_SHOTS=<folder>.
test("pictures", async ({ browser }) => {
  const dir = process.env.LIVE_SHOTS;
  test.skip(!dir, "only when asked for");
  test.setTimeout(200_000);
  mkdirSync(dir!, { recursive: true });
  for (const [card, w, h, step, contrast] of [
    ["calm", 390, 844, 0, "normal"], ["calm", 390, 844, 0, "high"], ["calm", 360, 640, 0, "normal"], ["say this", 360, 640, 0, "normal"], ["say this", 390, 844, 0, "normal"], ["careful", 390, 844, 0, "normal"], ["problem", 390, 844, 0, "normal"],
    ["calm", 390, 844, 4, "normal"], ["say this", 390, 844, 4, "normal"], ["careful", 360, 640, 4, "normal"], ["calm", 320, 568, 4, "normal"], ["quiet", 390, 844, 4, "normal"],
    ["calm", 844, 390, 0, "normal"], ["calm", 1151, 691, 0, "normal"], ["careful", 1366, 480, 0, "normal"], ["calm", 1366, 768, 0, "normal"],
  ] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await openCard(page, card, "en", contrast);
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${dir}/${card.replace(/\W+/g, "-")}-${w}x${h}-${100 + step * 25}${contrast === "high" ? "-high" : ""}.png` });
    await context.close();
  }
});
