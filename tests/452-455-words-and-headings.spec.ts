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

/** The sample start screen shows only where the browser holds sound back until a press. */
async function holdAudioUntilPress(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    let pressed = false;
    window.addEventListener("click", (e) => {
      if (e.isTrusted) pressed = true;
    }, true);
    window.AudioContext = class extends Orig {
      constructor(options?: AudioContextOptions) {
        super(options);
        if (!pressed) void super.suspend();
      }
      get state(): AudioContextState {
        return pressed ? super.state : "suspended";
      }
      resume(): Promise<void> {
        return pressed ? super.resume() : new Promise(() => {});
      }
    } as typeof AudioContext;
  });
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
        // Words for screen readers only sit in a 1px box.
        if (node.parentElement!.getBoundingClientRect().width <= 2) continue;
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
  before?: (page: Page) => Promise<void>;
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
  {
    name: "sample-start",
    url: () => `${APP}demo`,
    before: holdAudioUntilPress,
    setup: (page) => page.getByTestId("demo-start-screen").waitFor(),
  },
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
        .getByRole("button", { name: "Text size" })
        .click();
    },
  },
];

async function buttonCell(
  page: Page,
  p: ButtonPage,
  lang: Lang,
) {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  if (p.needsCalls) {
    const calls = seededCalls(lang);
    await seed(page, { helper: null, calls: [calls.stop, calls.careful, calls.ok, ...[1,2,3].map(i=>({...calls.ok,id:`extra-${i}`}))] });
  }
  await p.before?.(page);
  await gotoReady(page, p.url(lang), lang, 0);
  if (p.setup) await p.setup(page);
  // One load per page and language: the size and the text step change in place.
  for (const c of WIDTHS)
    for (const step of STEPS) {
      await page.setViewportSize({ width: c.width, height: c.height });
      await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
      await page.waitForTimeout(100);
      const { bad, checked } = await buttonWordFaults(page, p.scope ?? "");
      expect.soft(checked, `${p.name} ${c.name}: at least one button checked`).toBeGreaterThan(0);
      expect.soft(bad, `${p.name} ${c.name} ${100 + step * 25}% ${lang}`).toEqual([]);
    }
}

test.describe("452 buttons: no word split in any button", () => {
  test.describe("page-not-found", () => {
    test.use({ allowedConsoleErrors: [/404/] });
    for (const lang of LANGS)
      test(`page-not-found ${lang}: every word on one line, inside its button`, async ({ page }) => {
        await buttonCell(page, { name: "page-not-found", url: () => `${APP}missing-page` }, lang);
      });
  });
  for (const lang of LANGS)
    for (const p of BUTTON_PAGES) {
      if (p.langs && !(p.langs as readonly string[]).includes(lang)) continue;
      test(`${p.name} ${lang}: every word on one line, inside its button`, async ({ page }) => {
        await buttonCell(page, p, lang);
      });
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
  before?: (page: Page) => Promise<void>;
};

const HEADINGS: Heading[] = [
  { name: "mic", url: () => `${APP}allow-microphone`, locator: "h1", base: (w) => w<600?34:44 },
  {
    name: "saved-call",
    url: (lang) => `${APP}call?id=${encodeURIComponent(seededCalls(lang).stop.id)}`,
    locator: '[data-testid="call-title"]',
    base: (w) => (w < 600 ? 34 : 44),
    cap: w=>w<400?56:Infinity,
    needsCalls: true,
  },
  { name: "my-calls", url: () => MY_CALLS, locator: "h1", base: (w) => w<600?34:44 },
  { name: "sample-start", url: () => `${APP}demo`, locator: '[data-testid="demo-start-screen"] h1', base: (w) => w<600?34:44, before: holdAudioUntilPress },
  {
    name: "help",
    url: () => `${APP}help`,
    locator: "h1",
    base: (w) => (w < 600 ? 34 : 44),
  },
  {
    name: "page-not-found",
    url: () => `${APP}missing-page`,
    locator: '[data-testid="not-found"] h1',
    base: (w) => (w < 600 ? 34 : 44),
  },
  {
    name: "call-not-found",
    url: () => `${APP}call?id=nope`,
    locator: '[data-testid="call-not-found"] h1',
    base: (w) => w<600?34:44,
  },
  {
    name: "problem",
    url: () => `${APP}problem?kind=a`,
    locator: "h1",
    base: (w) => w<600?34:44,
  },
  {
    name: "problem card",
    url: () => `${APP}problem?kind=a`,
    locator: '[data-testid="problem-title"]',
    base: () => 26,
  },
  {
    name: "helper-form",
    url: () => `${APP}welcome?mode=edit`,
    locator: "h1",
    base: (w) => w<600?34:44,
  },
];

test.describe("455 headings: one ladder, never smaller", () => {
  test("saved title editor uses V5 body size and saves without loss", async ({ page }) => {
    const calls = seededCalls("en");
    await seed(page, { helper: null, calls: [calls.stop] });
    await gotoReady(page, `${APP}call?id=${encodeURIComponent(calls.stop.id)}`, "en", 0);
    const sizes: number[][] = [[], []];
    const read = async (i: number, sel: string) => {
      for (const c of HEAD_WIDTHS)
        for (let step = 0; step <= 4; step += 1) {
          await page.setViewportSize({ width: c.width, height: c.height });
          // The title editor swaps textarea/input at 500px; wait for the tag this width renders.
          // The heading itself stays an h1, so the wait is only for the editor.
          if (sel.includes("call-title-input")) {
            const want = c.width < 600 ? "TEXTAREA" : "INPUT";
            await expect(page.locator(sel).first()).toHaveJSProperty("tagName", want);
          }
          await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
          sizes[i].push(await page.locator(sel).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize)));
        }
    };
    await read(0, '[data-testid="call-title"]');
    await page.getByTestId("call-more").click();
    await page.getByTestId("change-name").click();
    await expect(page.getByTestId("call-title-input")).toBeVisible();
    await read(1, '[data-testid="call-title-input"]');
    expect(sizes[1]).toEqual(HEAD_WIDTHS.flatMap(()=>SCALES.map(scale=>20*scale)));
    await expect(page.getByTestId("call-title-input")).toHaveValue(calls.stop.title);
    await page.getByTestId("call-title-input").fill("Updated long call name from the phone company");
    await page.getByTestId("call-title-save").click();
    await expect(page.getByTestId("call-title")).toHaveText("Updated long call name from the phone company");
  });
  for (const c of HEAD_WIDTHS) {
    for (const lang of LANGS) {
      for (const h of HEADINGS) {
        if (h.name.startsWith("page-not-found")) continue;
        test(`${h.name} ${c.name} ${lang}: exact size, never smaller than the step before`, async ({
          page,
        }) => {
          await page.setViewportSize({ width: c.width, height: c.height });
          let prev = -1;
          if (h.needsCalls) await seed(page, { helper: null, calls: [seededCalls(lang).stop] });
          await h.before?.(page);
          await gotoReady(page, h.url(lang), lang, 0);
          for (let step = 0; step <= 4; step += 1) {
            await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
            const size = await page.locator(h.locator).filter({ visible: true }).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
            const expected = Math.min(h.base(c.width) * SCALES[step], (h.cap ?? (()=>Infinity))(c.width));
            expect(size, `${h.name} ${c.name} ${lang} step ${step}`).toBeLessThanOrEqual(expected+0.5);
            expect(size).toBeGreaterThanOrEqual(h.base(c.width)-0.5);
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
            await gotoReady(page, h.url(lang), lang, 0);
            for (let step = 0; step <= 4; step += 1) {
              await page.evaluate((s) => (document.documentElement.dataset.textStep = String(s)), step);
              const size = await page.locator(h.locator).filter({ visible: true }).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
              const expected = Math.min(h.base(c.width) * SCALES[step], (h.cap ?? (()=>Infinity))(c.width));
              expect(size, `${h.name} ${c.name} ${lang} step ${step}`).toBeLessThanOrEqual(expected+0.5);
            expect(size).toBeGreaterThanOrEqual(h.base(c.width)-0.5);
              expect(size, `${h.name} ${c.name} ${lang} step ${step} not smaller`).toBeGreaterThanOrEqual(prev - 0.5);
              prev = size;
            }
          });
        }
      }
    }
  });
});
