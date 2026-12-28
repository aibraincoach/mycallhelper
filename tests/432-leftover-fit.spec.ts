import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { midWordBreaksIntl, previewLang, SARAH_PHONE, seed, seededCalls } from "./i18n-helpers";
import type { ReactNode } from "react";
import { unbrokenNumbers } from "../components/UnbrokenNumbers";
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
  const frame = page.locator('.listen-more [data-testid="more-below"]');
  const place = await frame.getAttribute("data-place");
  const shown = await frame.getAttribute("data-shown");
  // Notes plus bas waits when a card word would sit under it. Press only when it is not waiting.
  if (shown === "true" && place !== "wait") {
    await frame.locator("button").click();
  } else if (place === "wait") {
    const hit = await page.evaluate(() => {
      const card = document.querySelector<HTMLElement>('[data-testid="status-careful"]')!;
      const pill = document.querySelector<HTMLElement>('.listen-more [data-testid="more-below"] button')!;
      const box = pill.getBoundingClientRect();
      const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      let node: Text | null;
      while ((node = walker.nextNode() as Text | null)) {
        const value = node.textContent ?? "";
        const re = /\S+/g;
        let match: RegExpExecArray | null;
        while ((match = re.exec(value))) {
          range.setStart(node, match.index);
          range.setEnd(node, match.index + match[0].length);
          for (const word of range.getClientRects()) {
            if (word.width < 1 || word.height < 1) continue;
            const overlapX = Math.min(word.right, box.right) - Math.max(word.left, box.left);
            const overlapY = Math.min(word.bottom, box.bottom) - Math.max(word.top, box.top);
            if (overlapX > 0.5 && overlapY > 0.5) return match[0];
          }
        }
      }
      return null;
    });
    expect(hit, "a card word would be under Notes plus bas").not.toBeNull();
    await page.evaluate(() => {
      const note = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')].pop();
      note?.scrollIntoView({ block: "nearest" });
    });
  }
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

// PM correction on PR 521: English at 320px keeps main's 24px stat padding.
// The one-time box match at 320x568, 100 to 200%, is recorded on the pull request.
test("English stat padding at 320px is 24px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openFront(page, "en", 0);
  const pads = await page.locator('[data-testid="front-stat"]').evaluateAll((els) =>
    els.map((el) => parseFloat(getComputedStyle(el).paddingLeft)),
  );
  expect(pads.length).toBeGreaterThan(0);
  expect(pads, "English .stat padding at 320px").toEqual(pads.map(() => 24));
});

function pieceText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(pieceText).join("");
  if (typeof node === "object" && "props" in node) {
    return pieceText((node as { props: { children?: ReactNode } }).props.children);
  }
  return "";
}

function piecesOf(text: string): string[] {
  return unbrokenNumbers(text).map(pieceText);
}

// Main split on any whitespace, including a no-break space, then joined a
// number run with a normal space. "$ US" is the only kept no-break pair.
test("unbrokenNumbers gives the same pieces as before for 60 % and 2 210", () => {
  expect(piecesOf("60 %"), "60 % with a normal space").toEqual(["60 %"]);
  expect(piecesOf("60\u00a0%"), "60 % with a no-break space").toEqual(["60 %"]);
  expect(piecesOf("2 210"), "2 210 with a normal space").toEqual(["2 210"]);
  expect(piecesOf("2\u00a0210"), "2 210 with a no-break space").toEqual(["2 210"]);
});
