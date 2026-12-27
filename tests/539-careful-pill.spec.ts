import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";
import { MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { previewLang } from "./i18n-helpers";
import { openScripted, routeChecks, SAMPLE_LINES, SARAH, say } from "./listening-script";
import { hear, installFakeCall, openRealListening, routeFakeCall } from "./73-real-path";

// Designer answer on PR 539: under 500px tall the Be careful heading is 30px times
// the scale. Card padding may fall from 18px to 16px. Notes below never lies on a
// card word at rest. More below stays as on main: it shows wherever a card word is
// cut. The word-overlap check is only for Notes below: that pill must not lie
// on a card word. More below is left as on main.

const VIEWS = [
  [844, 390],
  [740, 360],
  [667, 375],
  [640, 360],
  [568, 320],
] as const;

const STEPS = [0, 1, 2, 3, 4] as const;
const SCALE = [1, 1.25, 1.5, 1.75, 2] as const;

const ONE = [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }];
const TWO = [
  { quote: "it will be cut off today", why: "Real companies don't rush you like this." },
  { quote: "stay on the line", why: "A real company lets you hang up and call back." },
];

function expectedHead(width: number, step: number): number {
  const cap = width < 400 ? 40 : width < 500 ? 48 : 56;
  return Math.min(30 * SCALE[step], cap);
}

type Reason = { quote: string; why: string };

async function openLive(page: Page, width: number, height: number, contrast: "normal" | "high", lang: "en" | "fr" | "es", reasons: Reason[]) {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep: 0, contrast });
  if (lang !== "en") await previewLang(page, lang);
  await routeChecks(page, () => ({
    level: "careful",
    notes: ["Says my account will be cut off today."],
    reasons,
    highlight: 0,
  }));
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
}

async function openRestored(page: Page, width: number, height: number, contrast: "normal" | "high", lang: "en" | "fr" | "es", reasons: Reason[]) {
  await page.setViewportSize({ width, height });
  await seedSettings(page, { textStep: 0, contrast });
  if (lang !== "en") await previewLang(page, lang);
  await installFakeCall(page);
  await routeFakeCall(page, (text) => {
    if (text.toLowerCase().includes("cut off today")) {
      return {
        level: "careful" as const,
        notes: ["Says my account will be cut off today."],
        reasons,
        highlight: 0,
      };
    }
    return { level: "ok" as const, notes: ["Says he is Kevin from the phone company."] };
  });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (helper) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
  }, SARAH);
  await openRealListening(page);
  await page.locator('[data-testid="said-it"]').click({ timeout: 10_000 }).catch(() => {});
  await hear(page, SAMPLE_LINES[0]);
  await hear(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await page.getByTestId("listening").waitFor({ timeout: 15_000 });
  await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
}

async function rest(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(async () => page.locator(".v4-careful").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await page.evaluate(() => {
    scrollTo(0, 0);
    const body = document.querySelector("[data-listening-body]");
    if (body) body.scrollTop = 0;
  });
  await page.waitForTimeout(800);
}

async function measure(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="status-careful"]')!;
    const head = document.querySelector<HTMLElement>(".v4-careful-head")!;
    const frame = document.querySelector<HTMLElement>('.listen-more [data-testid="more-below"]');
    const waiting = frame?.getAttribute("data-place") === "wait";
    const shown = frame?.getAttribute("data-shown") === "true" && !waiting;
    const pillEl = shown ? frame!.querySelector("button") : null;
    const pill = pillEl?.getBoundingClientRect() ?? null;
    const body = document.querySelector<HTMLElement>("[data-listening-body]");
    const edge = Math.min(body?.getBoundingClientRect().bottom ?? window.innerHeight, window.innerHeight);
    const pad = getComputedStyle(card);
    let notesHit: string | null = null;
    let cut = false;
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    let node: Text | null;
    while ((node = walker.nextNode() as Text | null)) {
      const value = node.textContent ?? "";
      const re = /\S+/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(value))) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        for (const box of range.getClientRects()) {
          if (box.width < 1 || box.height < 1) continue;
          if (box.bottom > edge + 0.5) cut = true;
          if (!pill) continue;
          const overlapX = Math.min(box.right, pill.right) - Math.max(box.left, pill.left);
          const overlapY = Math.min(box.bottom, pill.bottom) - Math.max(box.top, pill.top);
          if (overlapX <= 0.5 || overlapY <= 0.5) continue;
          if (frame?.getAttribute("data-kind") === "notes") notesHit = match[0];
        }
      }
    }
    return {
      head: parseFloat(getComputedStyle(head).fontSize),
      padTop: parseFloat(pad.paddingTop),
      padBottom: parseFloat(pad.paddingBottom),
      shown,
      kind: frame?.getAttribute("data-kind") ?? null,
      place: frame?.getAttribute("data-place") ?? null,
      notesHit,
      cut,
    };
  });
}

async function wordsReachable(page: Page) {
  return page.evaluate(async () => {
    const card = document.querySelector<HTMLElement>('[data-testid="status-careful"]')!;
    const body = document.querySelector<HTMLElement>("[data-listening-body]");
    if (!body) return ["no listening body"];
    const words: { word: string; node: Text; start: number; end: number }[] = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    let node: Text | null;
    while ((node = walker.nextNode() as Text | null)) {
      const value = node.textContent ?? "";
      const re = /\S+/g;
      let match: RegExpExecArray | null;
      while ((match = re.exec(value))) words.push({ word: match[0], node, start: match.index, end: match.index + match[0].length });
    }
    const missed: string[] = [];
    const start = body.scrollTop;
    for (const item of words) {
      let seen = false;
      const limit = body.scrollHeight - body.clientHeight;
      for (let top = 0; top <= limit + 1; top += Math.max(24, body.clientHeight / 3)) {
        body.scrollTop = top;
        const range = document.createRange();
        range.setStart(item.node, item.start);
        range.setEnd(item.node, item.end);
        const box = range.getBoundingClientRect();
        const area = body.getBoundingClientRect();
        if (box.top >= area.top - 1 && box.bottom <= area.bottom + 1 && box.height > 0) {
          seen = true;
          break;
        }
      }
      if (!seen) missed.push(item.word);
    }
    body.scrollTop = start;
    return missed;
  });
}

async function checkCell(page: Page, width: number, step: number, previous: number) {
  await page.evaluate((s) => {
    document.documentElement.dataset.textStep = String(s);
  }, step);
  await rest(page);
  const m = await measure(page);
  const label = `${width} step ${step}`;
  expect(m.head, `${label} heading`).toBeCloseTo(expectedHead(width, step), 1);
  expect(m.head, `${label} not smaller than the step before`).toBeGreaterThanOrEqual(previous - 0.05);
  expect(m.padTop, `${label} top padding`).toBeGreaterThanOrEqual(16);
  expect(m.padTop, `${label} top padding`).toBeLessThanOrEqual(18);
  expect(m.padBottom, `${label} bottom padding`).toBeGreaterThanOrEqual(16);
  expect(m.padBottom, `${label} bottom padding`).toBeLessThanOrEqual(18);
  // Only Notes below: no card word under that pill. More below stays as on main.
  expect(m.notesHit, `${label} Notes below covers a card word`).toBeNull();
  if (m.cut) expect(m.shown && m.kind === "card", `${label} More below shows where a card word is cut`).toBe(true);
  await page.waitForTimeout(500);
  const again = await measure(page);
  expect(again.shown, `${label} pill shown stays`).toBe(m.shown);
  expect(again.kind, `${label} pill kind stays`).toBe(m.kind);
  expect(again.place, `${label} pill place stays`).toBe(m.place);
  expect(again.padTop, `${label} padding stays`).toBeCloseTo(m.padTop, 1);
  expect(again.padBottom, `${label} padding stays`).toBeCloseTo(m.padBottom, 1);
  expect(await wordsReachable(page), `${label} every card word can be scrolled into view`).toEqual([]);
  return m.head;
}

for (const cell of [
  { width: 667, height: 375, step: 0 },
  { width: 844, height: 390, step: 2 },
] as const) {
  test(`Be careful padding stays while scrolling ${cell.width}x${cell.height} step ${cell.step}`, async ({ page }) => {
    test.setTimeout(120_000);
    await openLive(page, cell.width, cell.height, "normal", "en", ONE);
    await page.evaluate((s) => {
      document.documentElement.dataset.textStep = String(s);
    }, cell.step);
    await rest(page);
    const first = await measure(page);
    const steps = await page.evaluate(async () => {
      const body = document.querySelector<HTMLElement>("[data-listening-body]");
      if (!body) return [{ padTop: -1, padBottom: -1, notesHit: "no listening body" }];
      const limit = body.scrollHeight - body.clientHeight;
      const seen: { padTop: number; padBottom: number; notesHit: string | null }[] = [];
      const card = document.querySelector<HTMLElement>('[data-testid="status-careful"]')!;
      const read = () => {
        const frame = document.querySelector<HTMLElement>('.listen-more [data-testid="more-below"]');
        const waiting = frame?.getAttribute("data-place") === "wait";
        const shown = frame?.getAttribute("data-shown") === "true" && !waiting;
        const pillEl = shown ? frame!.querySelector("button") : null;
        const pill = pillEl?.getBoundingClientRect() ?? null;
        let notesHit: string | null = null;
        const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        let node: Text | null;
        while ((node = walker.nextNode() as Text | null)) {
          const value = node.textContent ?? "";
          const re = /\S+/g;
          let match: RegExpExecArray | null;
          while ((match = re.exec(value))) {
            const range = document.createRange();
            range.setStart(node, match.index);
            range.setEnd(node, match.index + match[0].length);
            for (const box of range.getClientRects()) {
              if (!pill || box.width < 1 || box.height < 1) continue;
              const overlapX = Math.min(box.right, pill.right) - Math.max(box.left, pill.left);
              const overlapY = Math.min(box.bottom, pill.bottom) - Math.max(box.top, pill.top);
              if (overlapX > 0.5 && overlapY > 0.5 && frame?.getAttribute("data-kind") === "notes") notesHit = match[0];
            }
          }
        }
        const pad = getComputedStyle(card);
        return { padTop: parseFloat(pad.paddingTop), padBottom: parseFloat(pad.paddingBottom), notesHit };
      };
      const settle = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      for (let top = 0; top <= limit + 1; top += 10) {
        body.scrollTop = top;
        await settle();
        seen.push(read());
      }
      for (let top = limit; top >= 0; top -= 10) {
        body.scrollTop = top;
        await settle();
        seen.push(read());
      }
      body.scrollTop = 0;
      return seen;
    });
    for (const step of steps) {
      expect(step.padTop, `${cell.width} step ${cell.step} top padding stays`).toBeCloseTo(first.padTop, 1);
      expect(step.padBottom, `${cell.width} step ${cell.step} bottom padding stays`).toBeCloseTo(first.padBottom, 1);
      expect(step.notesHit, `${cell.width} step ${cell.step} Notes below covers a card word while scrolling`).toBeNull();
    }
  });
}

for (const restored of [false, true]) {
  for (const reasons of [ONE, TWO]) {
    for (const contrast of ["normal", "high"] as const) {
      for (const [width, height] of VIEWS) {
        const reasonWord = reasons.length === 1 ? "one reason" : "two reasons";
        const pathWord = restored ? "restored" : "live";
        test(`Be careful pill ${width}x${height} ${contrast} English ${reasonWord} ${pathWord}`, async ({ page }) => {
          test.setTimeout(180_000);
          if (restored) await openRestored(page, width, height, contrast, "en", reasons);
          else await openLive(page, width, height, contrast, "en", reasons);
          let previous = 0;
          for (const step of STEPS) previous = await checkCell(page, width, step, previous);
        });
      }
    }
  }
}

for (const restored of [false, true]) {
  for (const reasons of [ONE, TWO]) {
    for (const contrast of ["normal", "high"] as const) {
    for (const lang of ["fr", "es"] as const) {
      for (const [width, height] of VIEWS) {
        const reasonWord = reasons.length === 1 ? "one reason" : "two reasons";
        const pathWord = restored ? "restored" : "live";
        test(`Be careful pill ${width}x${height} ${contrast} ${lang} ${reasonWord} ${pathWord}`, async ({ page }) => {
          test.setTimeout(120_000);
          if (restored) await openRestored(page, width, height, contrast, lang, reasons);
          else await openLive(page, width, height, contrast, lang, reasons);
          let previous = 0;
          for (const step of [0, 4] as const) previous = await checkCell(page, width, step, previous);
        });
      }
    }
    }
  }
}
