// Issues 452 + 455: no button splits a word in the middle, and capped headings
// follow one ladder (40px under 400px wide, 48px from 400 to 499px, 56px up).
// One test per screen and language: the page opens once per width, then the
// window size and text step change live inside. Code and tests, no runs yet.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { installFakeCall, routeFakeCall } from "./73-real-path";
import { previewLang, seed, seededCalls } from "./i18n-helpers";
import {
  SAMPLE_LINES,
  SAMPLE_NOTES,
  sampleReply,
  type ReplyFor,
} from "./listening-script";

const WIDTHS = [
  { name: "320x568", width: 320, height: 568 },
  { name: "360x640", width: 360, height: 640 },
  { name: "390x844", width: 390, height: 844 },
  { name: "430x932", width: 430, height: 932 },
  { name: "768x1024", width: 768, height: 1024 },
  { name: "1366x768", width: 1366, height: 768 },
] as const;
type Cell = (typeof WIDTHS)[number];

const HEAD_WIDTHS = [
  { name: "390x844", width: 390, height: 844 },
  { name: "430x932", width: 430, height: 932 },
  { name: "1366x768", width: 1366, height: 768 },
] as const;

const LANGS = ["en", "fr", "es"] as const;
type Lang = (typeof LANGS)[number];
// Buttons: 100%, 150%, 200%. Headings: every step, exact size plus never smaller.
const BUTTON_STEPS = [0, 2, 4] as const;
const ALL_STEPS = [0, 1, 2, 3, 4] as const;
const SCALES = [1, 1.25, 1.5, 1.75, 2];

const capFor = (width: number) => (width < 400 ? 40 : width < 500 ? 48 : 56);

async function gotoFresh(page: Page, url: string, lang: Lang, c: Cell) {
  await page.setViewportSize({ width: c.width, height: c.height });
  await seedSettings(page, { textStep: 0, contrast: "normal" });
  if (lang !== "en") await previewLang(page, lang);
  await page.goto(url);
  await waitForHydration(page);
  await page.evaluate(() => document.fonts.ready);
}

// The app's own text-size mechanism, without a reload: the step attribute drives
// --text-scale, two frames let it apply, fonts.ready settles web fonts.
async function setLiveStep(page: Page, step: number) {
  await page.evaluate((s: number) => {
    try {
      const raw = window.localStorage.getItem("mch.settings");
      const cur = raw ? JSON.parse(raw) : {};
      window.localStorage.setItem(
        "mch.settings",
        JSON.stringify({ ...cur, textStep: s, contrast: "normal" }),
      );
    } catch {
      // about:blank: nothing to seed.
    }
    document.documentElement.setAttribute("data-text-step", String(s));
    return (async () => {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      await document.fonts.ready;
    })();
  }, step);
}

async function wordFaults(
  page: Page,
  scope: string,
): Promise<{ bad: string[]; checked: number }> {
  return page.evaluate((scopeSel: string) => {
    const bad: string[] = [];
    let checked = 0;
    const root = scopeSel ? document.querySelector(scopeSel) ?? document : document;
    for (const el of [...root.querySelectorAll("button, a")] as HTMLElement[]) {
      if (el.closest('[data-testid="call-row"], [data-testid="helper-line"]')) continue;
      const bb = el.getBoundingClientRect();
      if (bb.width === 0 || bb.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      if (el.tagName === "A") {
        const btnLike = cs.textDecorationLine === "none" || parseFloat(cs.minHeight) >= 40;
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

type Heading = {
  locator: string;
  base: (width: number) => number;
  cap?: (width: number) => number;
};

type Screen = {
  name: string;
  url: (lang: Lang) => string;
  langs?: readonly Lang[];
  widths?: readonly Cell[];
  needsCalls?: boolean;
  setup?: (page: Page) => Promise<void>;
  scope?: string;
  headings?: Heading[];
};

async function screenTest(page: Page, s: Screen, c: Cell, lang: Lang) {
  if (s.needsCalls) {
    const calls = seededCalls(lang);
    await seed(page, { helper: null, calls: [calls.stop, calls.careful, calls.ok] });
  }
  await gotoFresh(page, s.url(lang), lang, c);
  if (s.setup) await s.setup(page);
  let prev = -1;
  for (const step of ALL_STEPS) {
    await setLiveStep(page, step);
    const tag = `${s.name} ${c.name} ${lang} step ${step}`;
    if ((BUTTON_STEPS as readonly number[]).includes(step)) {
      const { bad, checked } = await wordFaults(page, s.scope ?? "");
      expect.soft(checked, `${tag}: at least one button checked`).toBeGreaterThan(0);
      expect.soft(bad, `${tag}: split or sticking-out words`).toEqual([]);
    }
    for (const h of s.headings ?? []) {
      if (!HEAD_WIDTHS.some((x) => x.name === c.name)) continue;
      const size = await page
        .locator(h.locator)
        .first()
        .evaluate((el) => parseFloat(getComputedStyle(el as Element).fontSize));
      const expected = Math.min(h.base(c.width) * SCALES[step], (h.cap ?? capFor)(c.width));
      expect.soft(size, `${tag} ${h.locator}: exact size`).toBeCloseTo(expected, 0);
      expect.soft(size, `${tag} ${h.locator}: never smaller`).toBeGreaterThanOrEqual(prev - 0.5);
      prev = size;
    }
  }
}

const SCREENS: Screen[] = [
  { name: "start", url: () => `${APP}welcome` },
  {
    name: "helper-form",
    url: () => `${APP}welcome?mode=edit`,
    headings: [{ locator: "h1", base: () => 32 }],
  },
  {
    name: "my-calls-empty",
    url: () => MY_CALLS,
    headings: [{ locator: "h1", base: () => 40 }],
  },
  {
    name: "my-calls-with-calls",
    url: () => MY_CALLS,
    needsCalls: true,
    headings: [{ locator: "h1", base: () => 40 }],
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
  {
    name: "allow-microphone",
    url: () => `${APP}allow-microphone`,
    headings: [{ locator: "h1", base: () => 32 }],
  },
  {
    name: "saved-call",
    url: (lang) => `${APP}call?id=${encodeURIComponent(seededCalls(lang).stop.id)}`,
    needsCalls: true,
    headings: [{ locator: '[data-testid="call-title"]', base: (w) => (w < 500 ? 30 : 40) }],
  },
  {
    name: "sample-start",
    url: () => `${APP}demo`,
    headings: [{ locator: "h1", base: () => 40 }],
  },
  {
    name: "help",
    url: () => `${APP}help`,
    headings: [{ locator: "h1", base: (w) => (w < 500 ? 34 : 44) }],
  },
  {
    name: "page-not-found",
    url: () => `${APP}missing-page`,
    headings: [
      { locator: '[data-testid="not-found"] h1', base: (w) => (w < 500 ? 36 : 56) },
      { locator: '[data-testid="not-found-band-title"]', base: () => 40 },
    ],
  },
  {
    name: "call-not-found",
    url: () => `${APP}call?id=nope`,
    headings: [{ locator: '[data-testid="call-not-found"] h1', base: () => 32 }],
  },
  {
    name: "text-settings",
    url: () => MY_CALLS,
    langs: ["en"] as const,
    setup: async (page) => {
      await page.getByRole("button", { name: "Text size, contrast, and language" }).click();
    },
  },
];

test.describe("452 buttons + 455 headings, one test per screen and language", () => {
  for (const s of SCREENS.filter((x) => x.name !== "page-not-found")) {
    for (const lang of s.langs ?? LANGS) {
      test(`${s.name} ${lang}: words whole in every button; headings on the ladder`, async ({
        page,
      }) => {
        for (const c of WIDTHS) await screenTest(page, s, c, lang);
      });
    }
  }

  test.describe("page-not-found", () => {
    test.use({ allowedConsoleErrors: [/404/] });
    for (const lang of LANGS) {
      test(`page-not-found ${lang}: words whole in every button; headings on the ladder`, async ({
        page,
      }) => {
        const s = SCREENS.find((x) => x.name === "page-not-found")!;
        for (const c of WIDTHS) await screenTest(page, s, c, lang);
      });
    }
  });

  const growingReply: ReplyFor = (text) => {
    const reply = sampleReply(text);
    if (reply.level === "stop") return reply;
    const heard = SAMPLE_LINES.filter((line) => text.includes(line)).length;
    return { ...reply, notes: SAMPLE_NOTES.slice(0, Math.max(1, heard)) };
  };

  // Couldn't-connect title: min(22px * step, 44px), 40px under 400px wide.
  for (const lang of LANGS) {
    test(`could-not-connect ${lang}: exact size, never smaller than the step before`, async ({
      page,
    }) => {
      for (const c of HEAD_WIDTHS) {
        await page.setViewportSize({ width: c.width, height: c.height });
        await seedSettings(page, { textStep: 0, contrast: "normal" });
        if (lang !== "en") await previewLang(page, lang);
        await installFakeCall(page);
        await routeFakeCall(page, growingReply);
        await page.route("https://api.openai.com/v1/realtime/calls", (route) => route.abort());
        await page.goto(MY_CALLS);
        await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
        await page.goto(`${APP}listening`);
        const failed = page.getByTestId("listen-connect-failed");
        await expect(failed).toBeVisible({ timeout: 15_000 });
        const head = failed.getByRole("heading");
        let prev = -1;
        for (const step of ALL_STEPS) {
          await setLiveStep(page, step);
          const size = await head.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
          const expected = Math.min(22 * SCALES[step], c.width < 400 ? 40 : 44);
          const tag = `could-not-connect ${c.name} ${lang} step ${step}`;
          expect.soft(size, `${tag}: exact size`).toBeCloseTo(expected, 0);
          expect.soft(size, `${tag}: never smaller`).toBeGreaterThanOrEqual(prev - 0.5);
          prev = size;
        }
      }
    });
  }

  for (const kind of ["a", "b", "c", "d", "e"] as const) {
    for (const lang of LANGS) {
      test(`problem-${kind} ${lang}: words whole in every button`, async ({ page }) => {
        const s: Screen = {
          name: `problem-${kind}`,
          url: () => `${APP}problem?kind=${kind}`,
          headings:
            kind === "a"
              ? [{ locator: "h1", base: () => 24, cap: (w) => Math.min(capFor(w), 48) }]
              : [],
        };
        for (const c of WIDTHS) await screenTest(page, s, c, lang);
      });
    }
  }
});
