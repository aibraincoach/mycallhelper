import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, waitForHydration } from "./helpers";
import { previewLang, SARAH_PHONE, seed, seededCalls } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say, settledCallPress } from "./listening-script";
import { en, messages, type Lang } from "../lib/i18n";

// Slice 49 (issue 14), phase (b): with lang=fr and lang=es, every screen shows no
// English from the dictionary. For each screen, every text node in the page and every
// aria-label, placeholder, title and alt is compared with English's strings; any exact
// match fails. Allowed: a string that is the same in both languages (the app's name,
// "Aa", "Notes"). The model's notes and the saved calls' titles are not dictionary
// strings (they stay English until phase c passes, Q3). <html lang> is asserted too.

function strings(obj: unknown): string[] {
  if (typeof obj === "string") return [obj];
  if (Array.isArray(obj)) return obj.flatMap(strings);
  if (obj && typeof obj === "object") return Object.values(obj).flatMap(strings);
  return [];
}

function needles(lang: Lang): string[] {
  const own = new Set(strings(messages(lang)).map((s) => s.trim()));
  return [...new Set(strings(en).map((s) => s.trim()))].filter((s) => s.length > 1 && !own.has(s));
}

async function englishOnPage(page: Page, list: string[]): Promise<string[]> {
  return page.evaluate((words) => {
    const set = new Set(words);
    const hits: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || parent.closest("script, style, noscript, nextjs-portal")) continue;
      // #446 / PR #449: React now renders titles as adjacent text nodes
      // (with spans around numbers). Adjacent text is one string: compare it
      // as a whole so a model-written "Call from ..." is not the dictionary
      // label "Call". Single-node dictionary labels are still checked.
      let previous = node.previousSibling;
      while (previous?.nodeType === Node.COMMENT_NODE) previous = previous.previousSibling;
      if (previous?.nodeType === Node.TEXT_NODE) continue;
      let text = node.textContent ?? "";
      for (let next = node.nextSibling; next; next = next.nextSibling) {
        if (next.nodeType === Node.COMMENT_NODE) continue;
        if (next.nodeType !== Node.TEXT_NODE) break;
        text += next.textContent ?? "";
      }
      text = text.trim();
      if (set.has(text)) hits.push(`text "${text}" in <${parent.tagName.toLowerCase()}${parent.dataset.testid ? ` data-testid=${parent.dataset.testid}` : ""}>`);
    }
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      for (const name of ["aria-label", "placeholder", "title", "alt"]) {
        const v = el.getAttribute(name)?.trim();
        if (v && set.has(v)) hits.push(`${name} "${v}" on <${el.tagName.toLowerCase()}>`);
      }
    }
    return hits;
  }, list);
}

for (const split of [false, true]) {
  test(`French saved call English scan detects an injected dictionary phrase (${split ? "split text nodes" : "one text node"})`, async ({ page }) => {
    await previewLang(page, "fr");
    const call = seededCalls("fr").stop;
    await seed(page, { helper: SARAH_PHONE, calls: [call] });
    await page.goto(`${APP}call?id=${call.id}`);
    await waitForHydration(page);
    await page.getByTestId("verdict-card").waitFor();
    await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe("fr");
    const list = needles("fr");
    expect(await englishOnPage(page, list)).toEqual([]);
    const phrase = en.myCalls.title;
    expect(list).toContain(phrase);
    await page.evaluate(({ phrase, split }) => {
      const probe = document.createElement("p");
      probe.dataset.testid = "english-scan-probe";
      if (split) {
        const at = phrase.indexOf(" ") + 1;
        probe.append(document.createTextNode(phrase.slice(0, at)), document.createTextNode(phrase.slice(at)));
      } else {
        probe.textContent = phrase;
      }
      document.querySelector('[data-testid="verdict-card"]')!.append(probe);
    }, { phrase, split });
    expect(await englishOnPage(page, list)).toEqual([
      `text "${phrase}" in <p data-testid=english-scan-probe>`,
    ]);
  });
}

type Screen = { name: string; firstVisit?: boolean; width?: number; run: (page: Page, lang: "fr" | "es") => Promise<void> };

const t = (lang: "fr" | "es") => messages(lang);

const SCREENS: Screen[] = [
  { name: "welcome (first visit)", firstVisit: true, run: async (page) => { await page.goto(`${APP}welcome`); await waitForHydration(page); } },
  {
    name: "welcome (errors)",
    firstVisit: true,
    run: async (page, lang) => {
      await page.goto(`${APP}welcome?mode=edit`);
      await waitForHydration(page);
      await page.locator('input[name="email"]').fill("not-an-email");
      await page.getByRole("button", { name: t(lang).welcome.save }).click();
      await page.getByTestId("name-error").waitFor();
    },
  },
  { name: "welcome (edit)", run: async (page) => { await seed(page, { helper: SARAH_PHONE }); await page.goto(`${APP}welcome?mode=edit`); await waitForHydration(page); } },
  { name: "my calls (empty)", run: async (page) => { await page.goto(MY_CALLS); await waitForHydration(page); await page.getByTestId("call-list-empty").waitFor(); } },
  {
    name: "my calls (calls)",
    run: async (page, lang) => {
      const c = seededCalls(lang);
      await seed(page, { helper: SARAH_PHONE, calls: [c.stop, c.careful, c.ok, c.falseAlarm, c.failed] });
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.getByTestId("call-list").waitFor();
    },
  },
  { name: "my calls (no helper, search with no match)", run: async (page, lang) => { await seed(page, { calls: Array.from({length:6},(_,i)=>({...seededCalls(lang).ok,id:`search-${i}`})) }); await page.goto(MY_CALLS); await waitForHydration(page); await page.getByTestId("search-button").click(); await page.getByTestId("call-search-input").fill("zebra"); await page.getByTestId("call-search-no-results").waitFor(); } },
  {
    name: "the Aa sheet with the Language row",
    width: 390,
    run: async (page) => {
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.getByTestId("text-size-trigger").click();
      await page.locator('[data-testid="readability-controls"][data-open="true"]').waitFor();
      await page.getByTestId("language-row").waitFor();
    },
  },
  { name: "allow microphone", run: async (page) => { await page.goto(`${APP}allow-microphone`); await waitForHydration(page); } },
  ...(["a", "b", "c", "d", "e"] as const).map((kind) => ({
    name: `problem ${kind}`,
    run: async (page: Page) => { await page.goto(`${APP}problem?kind=${kind}`); await waitForHydration(page); await page.getByTestId(`problem-${kind}`).waitFor(); },
  })),
  { name: "call not found", run: async (page) => { await page.goto(`${APP}call?id=nope`); await waitForHydration(page); await page.getByTestId("call-not-found").waitFor(); } },
  ...(["stop", "careful", "ok", "falseAlarm"] as const).map((key) => ({
    name: `summary ${key}`,
    run: async (page: Page, lang: "fr" | "es") => {
      const call = seededCalls(lang)[key];
      await seed(page, { helper: SARAH_PHONE, calls: [call] });
      await page.goto(`${APP}call?id=${call.id}`);
      await waitForHydration(page);
      await page.getByTestId("verdict-card").waitFor();
    },
  })),
  {
    name: "summary (everything said, delete dialog)",
    width:390,
    run: async (page, lang) => {
      const call = seededCalls(lang).stop;
      await seed(page, { helper: SARAH_PHONE, calls: [call] });
      await page.goto(`${APP}call?id=${call.id}`);
      await waitForHydration(page);
      await expect(page.locator('[data-call-action="saved-words-tab"]')).toBeVisible();
      await page.locator('[data-call-action="saved-words-tab"]').click();
      await page.getByTestId("saved-full-text").waitFor();
      await page.getByTestId("call-more").click();
      await page.getByTestId("delete-call").click();
      await page.getByTestId("delete-dialog").waitFor();
    },
  },
  { name: "summary failed", run: async (page, lang) => { const call = seededCalls(lang).failed; await seed(page, { calls: [call] }); await page.goto(`${APP}call?id=${call.id}`); await waitForHydration(page); await page.getByTestId("summary-failed").waitFor(); } },
  {
    name: "listening calm (reminder)",
    run: async (page) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE, reminder: true });
      await say(page, SAMPLE_LINES[0]);
      await page.waitForSelector('[data-testid="listening"][data-level="ok"]');
      await page.getByTestId("recording-reminder").waitFor();
      await page.getByTestId("note").first().waitFor();
    },
  },
  {
    name: "listening calm (said it)",
    run: async (page, lang) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE, reminder: true });
      await say(page, SAMPLE_LINES[0]);
      await settledCallPress(page.getByRole("button", { name: t(lang).listening.advice.saidIt }));
      await page.getByTestId("tip-card").waitFor();
      await page.getByTestId("note").first().waitFor();
    },
  },
  {
    name: "listening careful",
    run: async (page) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE });
      for (const line of SAMPLE_LINES.slice(0, 2)) await say(page, line);
      await page.waitForSelector('[data-testid="listening"][data-level="careful"]');
    },
  },
  {
    name: "listening STOP (emailed)",
    run: async (page) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE });
      for (const line of SAMPLE_LINES) await say(page, line);
      await page.waitForSelector('[data-testid="listening"][data-level="stop"]');
      await page.getByTestId("stop-email-status").waitFor();
      await page.waitForTimeout(500);
    },
  },
  {
    name: "listening STOP (email failed)",
    run: async (page) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE });
      await page.route("**/api/helper-email", (route) => route.fulfill({ status: 500, contentType: "application/json", body: '{"ok":false}' }));
      for (const line of SAMPLE_LINES) await say(page, line);
      await page.waitForSelector('[data-testid="listening"][data-level="stop"]');
      await page.waitForTimeout(1000);
    },
  },
  {
    name: "listening after a false alarm",
    run: async (page) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE });
      for (const line of SAMPLE_LINES) await say(page, line);
      await settledCallPress(page.getByTestId("false-alarm"));
      await page.waitForSelector('[data-testid="listening"][data-level="ok"]');
    },
  },
  ...(["c", "d"] as const).map((kind) => ({
    name: `listening problem ${kind}`,
    run: async (page: Page) => {
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH_PHONE });
      await say(page, SAMPLE_LINES[0]);
      await page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem(k), kind);
      await page.getByTestId(`problem-${kind}`).waitFor();
    },
  })),
  {
    name: "sample call start page",
    run: async (page) => {
      // As in proof/i18n-a: hold the audio so the start button stays.
      await page.addInitScript(() => {
        const Orig = window.AudioContext;
        window.AudioContext = class extends Orig {
          get state(): AudioContextState {
            return "suspended";
          }
          resume(): Promise<void> {
            return new Promise(() => {});
          }
        } as typeof AudioContext;
      });
      await page.goto(`${APP}demo`);
      await page.getByTestId("demo-start-button").waitFor();
    },
  },
];

for (const lang of ["fr", "es"] as const) {
  for (const screen of SCREENS) {
    test.describe(`${lang}: ${screen.name}`, () => {
      test.use({ returningVisitor: !screen.firstVisit, allowedConsoleErrors: [/500|Internal Server Error/] });
      test(`${lang}: ${screen.name} shows no English dictionary string`, async ({ page }) => {
        if (screen.width) await page.setViewportSize({ width: screen.width, height: 844 });
        await previewLang(page, lang);
        await screen.run(page, lang);
        await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(lang);
        expect(await englishOnPage(page, needles(lang))).toEqual([]);
      });
    });
  }

  test(`${lang}: the font has the accented letters (no fallback font)`, async ({ page }) => {
    await previewLang(page, lang);
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    const result = await page.evaluate(async () => {
      await document.fonts.ready;
      // Issue 278: "Inter Digits" sits first for U+0030-0039 only; check the letter font (Atkinson).
      const family =
        getComputedStyle(document.body)
          .fontFamily.split(",")
          .map((s) => s.trim())
          .find((s) => !/inter digits/i.test(s)) ?? "";
      const chars = "éèêàçœñ¿¡üÊÉÀÇ";
      const probe = (font: string) => {
        const c = document.createElement("canvas").getContext("2d")!;
        c.font = `32px ${font}`;
        return c.measureText(chars).width;
      };
      // Load the faces that cover these letters, then ask whether they are all available.
      const faces = await document.fonts.load(`16px ${family}`, chars);
      return { family, faces: faces.length, check: document.fonts.check(`16px ${family}`, chars), own: probe(family), fallback: probe("monospace") };
    });
    expect(result.faces, JSON.stringify(result)).toBeGreaterThan(0);
    expect(result.check, JSON.stringify(result)).toBe(true);
    // Drawn in the app's font, not the monospace fallback.
    expect(Math.abs(result.own - result.fallback), JSON.stringify(result)).toBeGreaterThan(1);
  });
}

test("en: <html lang> stays en and no Language-row text leaks into English screens", async ({ page }) => {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe("en");
  await expect(page.getByText(messages("fr").myCalls.title, { exact: true })).toHaveCount(0);
});
