import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { midWordBreaksIntl, previewLang, SARAH_PHONE, seed, seededCalls } from "./i18n-helpers";
import { messages } from "../lib/i18n";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const PICS = process.env.MCH_432_PICS;
async function shot(page: import("@playwright/test").Page, name: string) {
  if (!PICS) return;
  fs.mkdirSync(PICS, { recursive: true });
  await page.screenshot({ path: path.join(PICS, `${name}.png`), fullPage: false });
}

// Issue 432 leftovers after 488 and 417: words that still do not fit.
// Designer Dec 26: laptop headlines cap, French person row 8px, Gratuit on its
// own line, no split or cut words. Last four: Attention measure, $ US, notes probe.

const PHONES = [
  [320, 568],
  [360, 640],
  [390, 844],
  [430, 932],
] as const;
const STEPS = [0, 1, 2, 3, 4] as const;
const LAPTOPS = [1296, 1366, 1440, 1920] as const;

async function openFront(page: import("@playwright/test").Page, lang: "en" | "fr" | "es", step: number) {
  await seedSettings(page, { textStep: step, contrast: "normal" });
  if (lang !== "en") await previewLang(page, lang);
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
}

test("French and Spanish laptop headlines stay within the designer caps", async ({ page }) => {
  test.setTimeout(120_000);
  for (const lang of ["fr", "es"] as const) {
    const cap = lang === "fr" ? 114 : 128;
    for (const step of [3, 4] as const) {
      await openFront(page, lang, step);
      for (const width of LAPTOPS) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(80);
        const m = await page.evaluate(() => {
          const h1 = document.querySelector<HTMLElement>("#hero-title")!;
          const fs = parseFloat(getComputedStyle(h1).fontSize);
          const split: string[] = [];
          const walker = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
          let node: Text | null;
          while ((node = walker.nextNode() as Text | null)) {
            const text = node.textContent ?? "";
            for (const hit of text.matchAll(/\S+/g)) {
              const r = document.createRange();
              r.setStart(node, hit.index!);
              r.setEnd(node, hit.index! + hit[0].length);
              if ([...r.getClientRects()].filter((c) => c.width > 0).length !== 1) split.push(hit[0]);
            }
          }
          return { fs, split, lang: document.documentElement.lang };
        });
        expect(m.lang).toBe(lang);
        expect(m.fs, `${lang} h1 at ${width} ${100 + step * 25}%`).toBeLessThanOrEqual(cap + 0.1);
        expect(m.split, `${lang} h1 words stay whole at ${width}`).toEqual([]);
        if (width === 1296 || width === 1440) await shot(page, `headline-${lang}-${width}-${100 + step * 25}`);
      }
    }
  }
});

test("English laptop headline is unchanged at 1366, 200%", async ({ page }) => {
  await openFront(page, "en", 4);
  await page.setViewportSize({ width: 1366, height: 800 });
  const fs = await page.locator("#hero-title").evaluate((el) => getComputedStyle(el).fontSize);
  expect(fs).toBe("144px");
});

test("French person row keeps quelqu'un whole at 320 to 340, 175 and 200%", async ({ page }) => {
  test.setTimeout(90_000);
  await seed(page, { helper: null, calls: [seededCalls("fr").careful] });
  await previewLang(page, "fr");
  for (const width of [320, 340] as const) {
    for (const step of [3, 4] as const) {
      await page.setViewportSize({ width, height: 568 });
      await seedSettings(page, { textStep: step, contrast: "high" });
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.getByTestId("helper-line").waitFor();
      await page.evaluate(() => document.fonts.ready);
      const pad = await page.getByTestId("helper-line").evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
      expect(pad, `person row pad ${width} ${100 + step * 25}%`).toBe(8);
      const breaks = await midWordBreaksIntl(page);
      expect(breaks.filter((b) => /quelqu/i.test(b)), `quelqu'un whole at ${width}`).toEqual([]);
      await shot(page, `person-fr-${width}-${100 + step * 25}`);
    }
  }
});

test("English person row keeps 16px side padding at 320, 200%", async ({ page }) => {
  await seed(page, { helper: null, calls: [seededCalls("en").careful] });
  await page.setViewportSize({ width: 320, height: 568 });
  await seedSettings(page, { textStep: 4, contrast: "normal" });
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.getByTestId("helper-line").waitFor();
  const pad = await page.getByTestId("helper-line").evaluate((el) => parseFloat(getComputedStyle(el).paddingLeft));
  expect(pad).toBe(16);
});

test("French Gratuit sits on its own line at 320, 200%", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openFront(page, "fr", 4);
  const m = await page.evaluate(() => {
    const tag = document.querySelector<HTMLElement>('[data-testid="front-page"] p')!;
    const free = tag.querySelector("span")!;
    const fr = free.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(tag);
    const textRects = [...range.getClientRects()].filter((r) => r.width > 0);
    const sentence = textRects.filter((r) => r.top >= fr.bottom - 1);
    const firstSentence = sentence.sort((a, b) => a.top - b.top)[0];
    return {
      freeBottom: fr.bottom,
      sentenceTop: firstSentence?.top ?? 0,
      gap: firstSentence ? firstSentence.top - fr.bottom : -1,
      freeLeft: fr.left,
      sentenceLeft: firstSentence?.left ?? 0,
      overflow: tag.getBoundingClientRect().right - window.innerWidth,
      freeRight: fr.right,
    };
  });
  expect(m.overflow, "tag stays on the page").toBeLessThanOrEqual(0.5);
  expect(m.freeRight, "Gratuit stays on the page").toBeLessThanOrEqual(320.5);
  expect(m.gap, "sentence sits 8px under Gratuit").toBeGreaterThanOrEqual(7);
  expect(m.gap).toBeLessThanOrEqual(12);
  expect(Math.abs(m.sentenceLeft - m.freeLeft), "sentence is left-aligned with the tag").toBeLessThanOrEqual(8);
  await shot(page, "gratuit-fr-320-200");
});

test("French $ and US share a line from 320 to 1366", async ({ page }) => {
  test.setTimeout(120_000);
  await openFront(page, "fr", 0);
  for (const step of STEPS) {
    await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
    for (const width of [320, 360, 390, 430, 768, 1366] as const) {
      await page.setViewportSize({ width, height: 780 });
      await page.waitForTimeout(80);
      const split = await page.evaluate(() => {
        const bad: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('[data-testid="front-stat"] p')) {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let node: Text | null;
          const marks: Array<{ t: string; top: number }> = [];
          while ((node = walker.nextNode() as Text | null)) {
            const text = node.textContent ?? "";
            for (const hit of text.matchAll(/\$|\bUS\b/g)) {
              const r = document.createRange();
              r.setStart(node, hit.index!);
              r.setEnd(node, hit.index! + hit[0].length);
              const box = r.getBoundingClientRect();
              if (box.width > 0) marks.push({ t: hit[0], top: box.top });
            }
          }
          for (let i = 0; i < marks.length - 1; i += 1) {
            if (marks[i].t === "$" && marks[i + 1].t === "US" && Math.abs(marks[i].top - marks[i + 1].top) > 2)
              bad.push(`${el.textContent?.slice(0, 40)} $/${marks[i].top} US/${marks[i + 1].top}`);
          }
        }
        return bad;
      });
      expect(split, `$ US together at ${width} ${100 + step * 25}%`).toEqual([]);
      if ((width === 320 || width === 1366) && (step === 0 || step === 4)) {
        await page.locator('[data-testid="front-stat"]').first().scrollIntoViewIfNeeded();
        await shot(page, `dollar-fr-${width}-${100 + step * 25}`);
      }
    }
  }
});

test("Attention and Tenga cuidado stay inside the Be careful card at 320", async ({ page }) => {
  test.setTimeout(90_000);
  for (const lang of ["fr", "es"] as const) {
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await previewLang(page, lang);
    await routeChecks(page, sampleReply);
    await openScripted(page, { helper: SARAH });
    await say(page, SAMPLE_LINES[0]);
    await say(page, SAMPLE_LINES[1]);
    await expect(page.getByTestId("status-careful")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const step of [3, 4] as const) {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.evaluate((s) => {
        document.documentElement.dataset.textStep = String(s);
        document.querySelector("[data-listening-body]")!.scrollTop = 0;
      }, step);
      await page.waitForTimeout(120);
      const m = await page.evaluate(() => {
        const card = document.querySelector<HTMLElement>(".v4-careful")!;
        const head = document.querySelector<HTMLElement>(".v4-careful-head")!;
        const cr = card.getBoundingClientRect();
        const walker = document.createTreeWalker(head, NodeFilter.SHOW_TEXT);
        const out: string[] = [];
        let node: Text | null;
        while ((node = walker.nextNode() as Text | null)) {
          const text = node.textContent ?? "";
          for (let i = 0; i < text.length; i += 1) {
            if (!text[i].trim()) continue;
            const r = document.createRange();
            r.setStart(node, i);
            r.setEnd(node, i + 1);
            const box = r.getBoundingClientRect();
            if (box.left < cr.left - 0.5 || box.right > cr.right + 0.5) out.push(text[i]);
          }
        }
        return { out, title: head.textContent, cardW: cr.width };
      });
      expect(m.out, `${lang} ${m.title} inside card at 320 ${100 + step * 25}%`).toEqual([]);
    }
  }
});

test("French Be careful 844x390: probe after Notes plus bas, then the newest note end shows (fault not reproduced on main)", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 844, height: 390 });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  await previewLang(page, "fr");
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await say(page, SAMPLE_LINES[1]);
  await expect(page.getByTestId("status-careful")).toBeVisible();
  await expect(page.getByTestId("note")).toHaveCount(2);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);

  const snap = () =>
    page.evaluate(() => {
      const body = document.querySelector<HTMLElement>("[data-listening-body]")!;
      const notes = document.querySelector<HTMLElement>('[data-testid="note-scroll"]');
      const note = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')].pop();
      const live = document.querySelector<HTMLElement>('[data-testid="live-strip"]');
      return {
        flow: body.dataset.notesFlow ?? "",
        bodyTop: body.scrollTop,
        bodyClient: body.clientHeight,
        bodyScroll: body.scrollHeight,
        notesTop: notes?.scrollTop ?? null,
        notesClient: notes?.clientHeight ?? null,
        notesScroll: notes?.scrollHeight ?? null,
        noteBottom: note?.getBoundingClientRect().bottom ?? null,
        liveTop: live?.getBoundingClientRect().top ?? null,
        pill: document.querySelector('[data-testid="more-below"][data-shown="true"] button')?.textContent ?? null,
      };
    });

  const before = await snap();
  const pill = page.locator('[data-testid="more-below"][data-shown="true"] button');
  if (await pill.count()) await pill.click();
  const at50 = await page.waitForTimeout(50).then(snap);
  const at200 = await page.waitForTimeout(150).then(snap);
  const at600 = await page.waitForTimeout(400).then(snap);
  console.log("432-probe", JSON.stringify({ before, at50, at200, at600 }));

  const end = at600;
  expect(end.noteBottom, "newest note is on the page").not.toBeNull();
  const floor = end.liveTop ?? 390;
  expect(end.noteBottom!, "newest note end is above the live words").toBeLessThanOrEqual(floor + 1);
});

for (const lang of ["en", "fr", "es"] as const) {
  test(`front page and My calls: no split words at designer phone sizes, ${lang}`, async ({ page }) => {
    test.setTimeout(180_000);
    await seed(page, { helper: SARAH_PHONE, calls: [seededCalls(lang).careful] });
    if (lang !== "en") await previewLang(page, lang);
    for (const [width, height] of PHONES) {
      for (const step of STEPS) {
        await page.setViewportSize({ width, height });
        await seedSettings(page, { textStep: step, contrast: "normal" });
        await page.goto(APP);
        await waitForHydration(page);
        await page.evaluate(() => document.fonts.ready);
        const frontBreaks = await midWordBreaksIntl(page);
        expect(frontBreaks, `front ${lang} ${width}x${height} ${100 + step * 25}%`).toEqual([]);
        if (step === 4) await shot(page, `front-${lang}-${width}x${height}-200`);
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await page.getByTestId("helper-line").waitFor();
        const callBreaks = await midWordBreaksIntl(page);
        expect(callBreaks, `my calls ${lang} ${width}x${height} ${100 + step * 25}%`).toEqual([]);
        if (step === 4) await shot(page, `mycalls-${lang}-${width}x${height}-200`);
      }
    }
  });
}

// PM correction on PR 521: English at 320x568, 100 to 200%, must keep every
// box the same as on main. The 320px stat padding had no language scope.
const MAIN_BOXES = path.join(__dirname, "432-english-main-boxes.json");
const WRITE_MAIN_BOXES = process.env.MCH_432_WRITE_MAIN_BOXES === "1";

type Box = { path: string; x: number; y: number; w: number; h: number };

async function pageBoxes(page: import("@playwright/test").Page): Promise<Box[]> {
  await page.evaluate(() => window.scrollTo(0, 0));
  return page.evaluate(() => {
    const round = (n: number) => Math.round(n * 100) / 100;
    const pathOf = (el: Element) => {
      const parts: string[] = [];
      let node: Element | null = el;
      while (node && node !== document.documentElement) {
        const parent = node.parentElement;
        const idx = parent ? [...parent.children].indexOf(node) : 0;
        parts.push(`${node.tagName.toLowerCase()}:${idx}`);
        node = parent;
      }
      return parts.reverse().join("/");
    };
    return [...document.body.querySelectorAll("*")].map((el) => {
      const r = el.getBoundingClientRect();
      return { path: pathOf(el), x: round(r.x), y: round(r.y), w: round(r.width), h: round(r.height) };
    });
  });
}

function boxDiffs(got: Box[], want: Box[]): string[] {
  const diffs: string[] = [];
  if (got.length !== want.length) diffs.push(`element count ${got.length} vs main ${want.length}`);
  const n = Math.min(got.length, want.length);
  for (let i = 0; i < n; i += 1) {
    const a = got[i];
    const b = want[i];
    if (a.path !== b.path) diffs.push(`${a.path} vs main ${b.path}`);
    for (const key of ["x", "y", "w", "h"] as const) {
      if (Math.abs(a[key] - b[key]) > 0.6) diffs.push(`${a.path} ${key} ${a[key]} vs main ${b[key]}`);
    }
  }
  return diffs;
}

test("English front page and My calls keep the same boxes as main at 320x568, 100 to 200%", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 320, height: 568 });
  await seed(page, { helper: SARAH_PHONE, calls: [seededCalls("en").careful] });
  const captured: Record<string, Box[]> = {};
  const mainBoxes: Record<string, Box[]> = WRITE_MAIN_BOXES
    ? {}
    : (JSON.parse(fs.readFileSync(MAIN_BOXES, "utf8")) as Record<string, Box[]>);

  for (const step of STEPS) {
    const pct = 100 + step * 25;
    await seedSettings(page, { textStep: step, contrast: "normal" });
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    const front = await pageBoxes(page);
    captured[`front-${pct}`] = front;
    if (!WRITE_MAIN_BOXES) {
      expect(boxDiffs(front, mainBoxes[`front-${pct}`] ?? []), `English front ${pct}% boxes match main`).toEqual([]);
    }

    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.getByTestId("helper-line").waitFor();
    await page.evaluate(() => document.fonts.ready);
    const calls = await pageBoxes(page);
    captured[`mycalls-${pct}`] = calls;
    if (!WRITE_MAIN_BOXES) {
      expect(boxDiffs(calls, mainBoxes[`mycalls-${pct}`] ?? []), `English My calls ${pct}% boxes match main`).toEqual([]);
    }
  }

  if (WRITE_MAIN_BOXES) fs.writeFileSync(MAIN_BOXES, `${JSON.stringify(captured, null, 2)}\n`);
});

// PM correction on PR 521: texts through UnbrokenNumbers that hold a no-break
// space must keep main's HTML and lines, except "$ US".
const NBSP_LINES = path.join(__dirname, "432-nbsp-main-lines.json");
const NUMISH = /[0-9$€£¥%]/;

function textsThroughUnbroken(lang: "en" | "fr" | "es"): string[] {
  const t = messages(lang);
  const stats = Object.values(t.welcome.front.stats);
  return [...stats.flatMap((stat) => [stat.value, stat.label]), t.myCalls.sampleTitle, t.myCalls.untitled];
}

function nbspTexts(lang: "en" | "fr" | "es"): string[] {
  return textsThroughUnbroken(lang).filter((text) => text.includes("\u00a0"));
}

function mainUnbrokenHtml(text: string, numClass: string): string {
  const units: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (!run.length) return;
    const joined = run.join(" ");
    units.push(/\d/.test(joined) ? `<span class="${numClass}">${joined}</span>` : joined);
    run = [];
  };
  text.split(/\s+/).forEach((tok) => {
    if (NUMISH.test(tok)) run.push(tok);
    else {
      flush();
      units.push(tok);
    }
  });
  flush();
  return units.join(" ");
}

function keptDollarUsHtml(text: string, numClass: string): string {
  const units: string[] = [];
  let run: string[] = [];
  const flush = () => {
    if (!run.length) return;
    const joined = run.join(" ");
    units.push(/\d/.test(joined) ? `<span class="${numClass}">${joined}</span>` : joined);
    run = [];
  };
  const tokens: string[] = [];
  const dollarUsTok = /^\$\u00a0US[.,;:!?]?$/;
  for (const tok of text.split(/[^\S\u00a0]+/)) {
    if (dollarUsTok.test(tok)) tokens.push(tok);
    else tokens.push(...tok.split("\u00a0"));
  }
  tokens.forEach((tok) => {
    if (NUMISH.test(tok) && !dollarUsTok.test(tok)) run.push(tok);
    else {
      flush();
      units.push(tok);
    }
  });
  flush();
  return units.join(" ");
}

type WordLine = { word: string; top: number };

function relativeLines(words: WordLine[]): Array<{ word: string; line: number }> {
  const base = words[0]?.top ?? 0;
  return words.map((w) => ({ word: w.word, line: Math.round((w.top - base) * 10) / 10 }));
}

function lineDiffs(got: WordLine[], want: WordLine[]): string[] {
  const a = relativeLines(got);
  const b = relativeLines(want);
  const diffs: string[] = [];
  if (a.length !== b.length) diffs.push(`word count ${a.length} vs main ${b.length}`);
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    if (a[i].word !== b[i].word) diffs.push(`${a[i].word} vs main ${b[i].word}`);
    if (Math.abs(a[i].line - b[i].line) > 0.6) diffs.push(`${a[i].word} line ${a[i].line} vs main ${b[i].line}`);
  }
  return diffs;
}

async function frontStatHtmlAndLines(page: import("@playwright/test").Page) {
  return page.evaluate(() => {
    const stats = [...document.querySelectorAll<HTMLElement>('[data-testid="front-stat"]')];
    return stats.flatMap((stat) =>
      [...stat.querySelectorAll("p")].slice(0, 2).map((p) => {
        const words: Array<{ word: string; top: number }> = [];
        const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        let node: Text | null;
        while ((node = walker.nextNode() as Text | null)) {
          const text = node.textContent ?? "";
          for (const hit of text.matchAll(/\S+/g)) {
            const r = document.createRange();
            r.setStart(node, hit.index!);
            r.setEnd(node, hit.index! + hit[0].length);
            const box = r.getBoundingClientRect();
            if (box.width > 0) words.push({ word: hit[0], top: Math.round(box.top * 100) / 100 });
          }
        }
        return { html: p.innerHTML, text: p.textContent ?? "", words };
      }),
    );
  });
}

test("UnbrokenNumbers no-break spaces keep main HTML and lines, except $ US", async ({ page }) => {
  test.setTimeout(180_000);
  const listed = {
    en: nbspTexts("en"),
    fr: nbspTexts("fr"),
    es: nbspTexts("es"),
  };
  if (!WRITE_MAIN_BOXES) {
    expect(listed.en, "English dictionary texts through UnbrokenNumbers with a no-break space").toEqual([]);
    expect(listed.es, "Spanish dictionary texts through UnbrokenNumbers with a no-break space").toEqual([]);
    expect(listed.fr, "French dictionary texts through UnbrokenNumbers with a no-break space").toEqual([
      "7,7 milliards $\u00a0US",
      "perdus par les Américains de 60 ans et plus en 2025, environ 60\u00a0% de plus qu'en 2024.",
      "Jusqu'à 81,5 milliards $\u00a0US",
      "2\u00a0210 $\u00a0US",
      "la perte médiane des personnes aînées quand la fraude commence par un appel. Sur les réseaux sociaux, c'est 650 $\u00a0US.",
      "5 à 10\u00a0%",
      "des fraudes au Canada sont signalées. Malgré cela, les pertes déclarées ont atteint 704\u00a0millions de dollars canadiens en 2025.",
    ]);
  }

  const captured: Record<string, WordLine[][]> = {};
  const mainLines: Record<string, WordLine[][]> = WRITE_MAIN_BOXES
    ? {}
    : (JSON.parse(fs.readFileSync(NBSP_LINES, "utf8")) as Record<string, WordLine[][]>);

  await page.setViewportSize({ width: 320, height: 568 });
  for (const lang of ["en", "fr", "es"] as const) {
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    if (lang !== "en") await previewLang(page, lang);
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(() => document.fonts.ready);
    for (const step of STEPS) {
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      await page.waitForTimeout(80);
      const pct = 100 + step * 25;
      const rows = await frontStatHtmlAndLines(page);
      captured[`${lang}-${pct}`] = rows.map((row) => row.words);
      const texts = Object.values(messages(lang).welcome.front.stats).flatMap((stat) => [stat.value, stat.label]);
      if (!WRITE_MAIN_BOXES) {
        const numClass = await page.locator('[data-testid="front-stat"] span').first().evaluate((el) => el.className);
        rows.forEach((row, i) => {
          const text = texts[i];
          if (!text.includes("\u00a0")) return;
          const wantHtml = text.includes("$\u00a0US") ? keptDollarUsHtml(text, numClass) : mainUnbrokenHtml(text, numClass);
          const html = row.html.replace(/&nbsp;/g, "\u00a0").replace(/<!-- -->/g, "");
          expect(html, `${lang} ${pct}% HTML ${text.slice(0, 40)}`).toBe(wantHtml);
          if (!text.includes("$\u00a0US")) expect(html.includes("\u00a0"), `${lang} no leftover no-break space`).toBe(false);
          if (text.includes("$\u00a0US")) {
            const dollar = row.words.find((w) => w.word === "$" || w.word.startsWith("$"));
            const us = row.words.find((w) => w.word === "US" || w.word.startsWith("US") || w.word.includes("US"));
            expect(dollar, `${lang} $ present`).toBeTruthy();
            expect(us, `${lang} US present`).toBeTruthy();
            expect(Math.abs((dollar?.top ?? 0) - (us?.top ?? 1)), `${lang} $ US share a line at ${pct}%`).toBeLessThanOrEqual(2);
          }
        });
        const want = mainLines[`${lang}-${pct}`] ?? [];
        rows.forEach((row, i) => {
          const text = texts[i];
          if (!text.includes("\u00a0")) return;
          const mainWords = want[i] ?? [];
          if (!text.includes("$\u00a0US")) {
            expect(lineDiffs(row.words, mainWords), `${lang} ${pct}% lines ${text.slice(0, 40)}`).toEqual([]);
          } else {
            const skip = (w: WordLine) => w.word === "$" || w.word === "US" || w.word === "US." || w.word.includes("$");
            const gotRest = row.words.filter((w) => !skip(w));
            const wantRest = mainWords.filter((w) => !skip(w));
            expect(lineDiffs(gotRest, wantRest), `${lang} ${pct}% lines except $ US ${text.slice(0, 40)}`).toEqual([]);
          }
        });
      }
    }
  }

  if (WRITE_MAIN_BOXES) fs.writeFileSync(NBSP_LINES, `${JSON.stringify(captured, null, 2)}\n`);
});
