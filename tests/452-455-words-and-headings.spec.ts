// Issues 452 + 455: no button splits a word in the middle, and capped headings
// follow one ladder (40px under 400px wide, 48px from 400 to 499px, 56px up).
// Code and tests, no runs yet. Compared with main by the PM's runs.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { previewLang, seed, seededCalls } from "./i18n-helpers";

const WIDTHS = [
  { name: "320x568", width: 320, height: 568 },
  { name: "360x640", width: 360, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "430x932", width: 430, height: 932 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1366x768", width: 1366, height: 768 },
] as const;

const LANGS = ["en", "fr", "es"] as const;
type Lang = (typeof LANGS)[number];
// 100%, 150%, 200%: textStep 0, 2, 4.
const STEPS = [0, 2, 4] as const;
const SCALES = [1, 1.25, 1.5, 1.75, 2];

const capFor = (width: number) => (width < 400 ? 40 : width < 500 ? 48 : 56);

async function gotoReady(
  page: Page,
  url: string,
  lang: Lang,
  step: number,
) {
  await seedSettings(page, { textStep: step, contrast: "normal" });
  if (lang !== "en") await previewLang(page, lang);
  await page.goto(url);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
}

async function buttonWordFaults(
  page: Page,
  scope: string,
): Promise<{ bad: string[]; checked: number }> {
  return page.evaluate((scopeSel: string) => {
    const bad: string[] = [];
    let checked = 0;
    const root = scopeSel ? document.querySelector(scopeSel) ?? document : document;
    const els = [...root.querySelectorAll("button, a")] as HTMLElement[];
    for (const el of els) {
      if (el.closest('[data-testid="call-row"], [data-testid="helper-line"]')) continue;
      const bb = el.getBoundingClientRect();
      if (bb.width === 0 || bb.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.tagName === "A") {
        const btnLike =
          cs.textDecorationLine === "none" || parseFloat(cs.minHeight) >= 40;
        if (!btnLike) continue;
      }
      const label = (el.innerText ?? "").replace(/\s+/g, " ").trim();
      // Names and numbers a person typed must still wrap, so they are out.
      if (/sarah|416-555|1-888-495|\d{3}-\d{3}-\d{4}/i.test(label)) continue;
      if (!label) continue;
      checked += 1;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Text | null;
      while ((node = walker.nextNode() as Text | null)) {
        const text = node.textContent ?? "";
        let at = 0;
        for (const w of text.split(/\s+/)) {
          if (!w) continue;
          const start = text.indexOf(w, at);
          const r = document.createRange();
          r.setStart(node, start);
          r.setEnd(node, start + w.length);
          const wr = r.getBoundingClientRect();
          if (r.getClientRects().length !== 1) {
            bad.push(`${label} :: word "${w}" is split over lines`);
          } else if (wr.left < bb.left - 1 || wr.right > bb.right + 1) {
            bad.push(
              `${label} :: word "${w}" sticks out (${Math.round(wr.width)}px in ${Math.round(bb.width)}px)`,
            );
          }
          at = start + w.length;
        }
      }
    }
    return { bad, checked };
  }, scope);
}

type ButtonPage = {
  name: string;
  url: (lang: Lang) => string;
  langs?: readonly Lang[];
  setup?: (page: Page) => Promise<void>;
  scope?: string;
  needsCalls?: boolean;
};

const BUTTON_PAGES: ButtonPage[] = [
  { name: "start", url: () => `${APP}welcome` },
  { name: "helper-form", url: () => `${APP}welcome?mode=edit` },
  { name: "my-calls-empty", url: () => MY_CALLS },
  {
    name: "my-calls-with-calls",
    url: () => MY_CALLS,
    needsCalls: true,
  },
  {
    name: "my-calls-searching",
    url: () => MY_CALLS,
    needsCalls: true,
    setup: async (page) => {
      await page.getByTestId("search-button").click();
      await page.getByTestId("call-search-input").fill("call");
    },
  },
  { name: "allow-microphone", url: () => `${APP}allow-microphone` },
  {
    name: "saved-call",
    url: (lang) => `${APP}call?id=${encodeURIComponent(seededCalls(lang).stop.id)}`,
    needsCalls: true,
  },
  { name: "sample-start", url: () => `${APP}demo` },
  { name: "help", url: () => `${APP}help` },
  {
    name: "call-not-found",
    url: () => `${APP}call?id=nope`,
  },
  ...(["a", "b", "c", "d", "e"] as const).map((kind) => ({
    name: `problem-${kind}`,
    url: () => `${APP}problem?kind=${kind}`,
  })),
  {
    name: "text-settings",
    url: () => MY_CALLS,
    langs: ["en"] as const,
    setup: async (page) => {
      await page
        .getByRole("button", { name: "Text size, contrast, and language" })
        .click();
    },
  },
];

async function buttonCell(
  page: Page,
  p: ButtonPage,
  c: { name: string; width: number; height: number },
  lang: Lang,
  step: number,
) {
  await page.setViewportSize({ width: c.width, height: c.height });
  if (p.needsCalls) {
    const calls = seededCalls(lang);
    await seed(page, { helper: null, calls: [calls.stop, calls.careful, calls.ok] });
  }
  await gotoReady(page, p.url(lang), lang, step);
  if (p.setup) await p.setup(page);
  const { bad, checked } = await buttonWordFaults(page, p.scope ?? "");
  expect(checked, `${p.name}: at least one button checked`).toBeGreaterThan(0);
  expect(bad, `${p.name} ${c.name} ${lang} step ${step}`).toEqual([]);
}

test.describe("452 buttons: no word split in any button", () => {
  test.describe("page-not-found", () => {
    test.use({ allowedConsoleErrors: [/404/] });
    for (const c of WIDTHS) {
      for (const lang of LANGS) {
        for (const step of STEPS) {
          test(`page-not-found ${c.name} ${100 + step * 25}% ${lang}: every word on one line, inside its button`, async ({
            page,
          }) => {
            await buttonCell(page, { name: "page-not-found", url: () => `${APP}missing-page` }, c, lang, step);
          });
        }
      }
    }
  });
  for (const c of WIDTHS) {
    for (const lang of LANGS) {
      for (const step of STEPS) {
        for (const p of BUTTON_PAGES) {
          if (p.langs && !(p.langs as readonly string[]).includes(lang)) continue;
          test(`${p.name} ${c.name} ${100 + step * 25}% ${lang}: every word on one line, inside its button`, async ({
            page,
          }) => {
            await buttonCell(page, p, c, lang, step);
          });
        }
      }
    }
  }
});

const HEAD_WIDTHS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "430x932", width: 430, height: 932 },
  { name: "1366x768", width: 1366, height: 768 },
] as const;

type Heading = {
  name: string;
  url: (lang: Lang) => string;
  locator: string;
  base: (width: number) => number;
  cap?: (width: number) => number;
  needsCalls?: boolean;
};

const HEADINGS: Heading[] = [
  { name: "mic", url: () => `${APP}allow-microphone`, locator: "h1", base: () => 32 },
  {
    name: "saved-call",
    url: (lang) => `${APP}call?id=${encodeURIComponent(seededCalls(lang).stop.id)}`,
    locator: '[data-testid="call-title"]',
    base: (w) => (w < 500 ? 30 : 40),
    needsCalls: true,
  },
  { name: "my-calls", url: () => MY_CALLS, locator: "h1", base: () => 40 },
  { name: "sample-start", url: () => `${APP}demo`, locator: "h1", base: () => 40 },
  {
    name: "help",
    url: () => `${APP}help`,
    locator: "h1",
    base: (w) => (w < 500 ? 34 : 44),
  },
  {
    name: "page-not-found",
    url: () => `${APP}missing-page`,
    locator: '[data-testid="not-found"] h1',
    base: (w) => (w < 500 ? 36 : 56),
  },
  {
    name: "page-not-found-band",
    url: () => `${APP}missing-page`,
    locator: '[data-testid="not-found-band-title"]',
    base: () => 40,
  },
  {
    name: "call-not-found",
    url: () => `${APP}call?id=nope`,
    locator: '[data-testid="call-not-found"] h1',
    base: () => 32,
  },
  {
    name: "problem",
    url: () => `${APP}problem?kind=a`,
    locator: "h1",
    base: () => 24,
    cap: (w) => Math.min(capFor(w), 48),
  },
  {
    name: "helper-form",
    url: () => `${APP}welcome?mode=edit`,
    locator: "h1",
    base: () => 32,
  },
];

test.describe("455 headings: one ladder, never smaller", () => {
  for (const c of HEAD_WIDTHS) {
    for (const lang of LANGS) {
      for (const h of HEADINGS) {
        if (h.name.startsWith("page-not-found")) continue;
        test(`${h.name} ${c.name} ${lang}: exact size, never smaller than the step before`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: c.width, height: c.height });
          let prev = -1;
          for (let step = 0; step <= 4; step += 1) {
            if (h.needsCalls) {
              const calls = seededCalls(lang);
              await seed(page, { helper: null, calls: [calls.stop] });
            }
            await gotoReady(page, h.url(lang), lang, step);
            const size = await page.locator(h.locator).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
            const expected = Math.min(h.base(c.width) * SCALES[step], (h.cap ?? capFor)(c.width));
            expect(size, `${h.name} ${c.name} ${lang} step ${step}`).toBeCloseTo(expected, 0);
            expect(size, `${h.name} ${c.name} ${lang} step ${step} not smaller`).toBeGreaterThanOrEqual(prev - 0.5);
            prev = size;
          }
        });
      }
    }
  }

  test.describe("page-not-found", () => {
    test.use({ allowedConsoleErrors: [/404/] });
    for (const c of HEAD_WIDTHS) {
      for (const lang of LANGS) {
        for (const h of HEADINGS.filter((x) => x.name.startsWith("page-not-found"))) {
          test(`${h.name} ${c.name} ${lang}: exact size, never smaller than the step before`, async ({
            page,
          }) => {
            await page.setViewportSize({ width: c.width, height: c.height });
            let prev = -1;
            for (let step = 0; step <= 4; step += 1) {
              await gotoReady(page, h.url(lang), lang, step);
              const size = await page.locator(h.locator).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
              const expected = Math.min(h.base(c.width) * SCALES[step], (h.cap ?? capFor)(c.width));
              expect(size, `${h.name} ${c.name} ${lang} step ${step}`).toBeCloseTo(expected, 0);
              expect(size, `${h.name} ${c.name} ${lang} step ${step} not smaller`).toBeGreaterThanOrEqual(prev - 0.5);
              prev = size;
            }
          });
        }
      }
    }
  });
});
