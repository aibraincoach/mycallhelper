import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { previewLang, SARAH_PHONE, seed } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";
import { installFakeCall, routeFakeCall } from "./73-real-path";

test.use({ allowedConsoleErrors: [/ERR_FAILED|Failed to load resource/] });

function cssFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? cssFiles(file) : file.endsWith(".css") ? [file] : [];
  });
}

test("app font declarations use the self-hosted font tokens", () => {
  const hits: string[] = [];
  for (const file of [...cssFiles("app"), ...cssFiles("components")]) {
    const css = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const rule of css.matchAll(/(?:^|[;{])\s*font(?:-family)?\s*:\s*([^;}]+)/gim)) {
      if (/\b(?:Atkinson Hyperlegible(?: Next)?|Literata)\b/i.test(rule[1])) {
        if (!(file === "app/globals.css" && rule[1].trim() === '"Atkinson Hyperlegible Next"')) hits.push(`${file}: ${rule[1].trim()}`);
      }
    }
  }
  expect(hits).toEqual([]);
});

// CDP reports the fonts Chromium used to paint each node's text, including
// whether the glyphs came from a downloaded font. Computed font-family alone
// would pass even if the named font silently fell back to Arial or Georgia.
async function checkRenderedFonts(page: Page, cell: string) {
  await page.evaluate(() => document.fonts.ready);
  const words = await page.evaluate(() => {
    const parents = new Set<HTMLElement>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || !/[\p{L}\p{N}]/u.test(node.textContent ?? "")) continue;
      if (parent.closest("script, style, svg, nextjs-portal, .visually-hidden, [hidden]")) continue;
      if (getComputedStyle(parent).visibility !== "visible") continue;
      range.selectNodeContents(node);
      if (![...range.getClientRects()].some((rect) => rect.width > 1 && rect.height > 1)) continue;
      parents.add(parent);
    }
    return [...parents].map((el, index) => {
      el.dataset.fontProbe = String(index);
      const text = [...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent).join("").trim();
      return { text, title: el.matches(".listen-title"), pillArrow: text.endsWith("↓") && !!el.closest('[data-testid="more-below"]') };
    });
  });
  expect(words.length, `${cell}: rendered text nodes`).toBeGreaterThan(0);
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("DOM.enable");
    await session.send("CSS.enable");
    const { root } = await session.send("DOM.getDocument");
    const faults: string[] = [];
    for (const [index, word] of words.entries()) {
      const { nodeId } = await session.send("DOM.querySelector", { nodeId: root.nodeId, selector: `[data-font-probe="${index}"]` });
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId });
      const appFonts = fonts.filter((font) => font.isCustomFont && /^Atkinson Hyperlegible Next\b/.test(font.familyName));
      const fallback = fonts.filter((font) => !appFonts.includes(font));
      // The down-arrow in the More below pill is outside Atkinson's Latin subset.
      // Its single DejaVu glyph is allowed only in this actual pill; every word still uses a web font.
      const arrowOnly = word.pillArrow && fallback.length === 1 && fallback[0].familyName === "DejaVu Sans" && fallback[0].glyphCount === 1;
      const titleFont = !word.title || appFonts.some((font) => font.familyName === "Atkinson Hyperlegible Next");
      const lettersUseBodyFace = !/\p{L}/u.test(word.text) || appFonts.some((font) => /^Atkinson Hyperlegible Next\b/.test(font.familyName));
      if (!appFonts.length || !titleFont || !lettersUseBodyFace || (fallback.length > 0 && !arrowOnly)) {
        faults.push(`${word.text}: ${fonts.map((font) => `${font.familyName} (${font.glyphCount} glyphs${font.isCustomFont ? ", web font" : ""})`).join(", ") || "no rendered font"}`);
      }
    }
    expect.soft(faults, `${cell}: every rendered word uses an app font`).toEqual([]);
  } finally {
    await session.detach();
    await page.evaluate(() => document.querySelectorAll("[data-font-probe]").forEach((el) => el.removeAttribute("data-font-probe")));
  }
}

const STATES = ["connecting", "connection-failed", "say-this", "calm", "quiet", "careful", "careful-own-line", "stop", "problem-c", "problem-d", "problem-f", "stopped", "after-call", "problem-a", "problem-b"] as const;

for (const lang of ["en", "fr", "es"] as const) {
  for (const state of STATES) {
    test(`${lang}: ${state} uses the app's rendered fonts`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedSettings(page, { textStep: 0, contrast: "normal" });
      if (lang !== "en") await previewLang(page, lang);
      await routeChecks(page, (text) => {
        const reply = sampleReply(text);
        if (state === "careful-own-line" && reply.level === "careful") {
          return { ...reply, reasons: [{ quote: "keep this secret from your family", why: "A trustworthy caller will not ask you to hide the call." }] };
        }
        return reply;
      });
      const standalone = state === "problem-a" || state === "problem-b";
      let card: string;
      if (standalone) {
        await page.goto(`/problem?kind=${state.slice(-1)}`);
        card = state;
      } else if (state === "connecting" || state === "connection-failed") {
        await installFakeCall(page);
        await routeFakeCall(page, sampleReply);
        await seed(page, { helper: SARAH_PHONE });
        await page.route("https://api.openai.com/v1/realtime/calls", (route) => {
          if (state === "connection-failed") return route.abort();
          // Keep the fake SDP request pending so Connecting stays on screen.
        });
        await waitForHydration(page);
        await page.evaluate(() => sessionStorage.setItem("mch.startIntent", String(Date.now())));
        await page.goto(`${APP}listening`);
        card = state === "connecting" ? "listen-connecting" : "listen-connect-failed";
      } else {
        await openScripted(page, { helper: SARAH_PHONE, reminder: state === "say-this" });
        card = state === "say-this" ? "recording-reminder" : "tip-card";
        await say(page, SAMPLE_LINES[0]);
        await expect(page.getByTestId("note").first()).toBeVisible();
        if (state === "quiet") {
          await page.evaluate(() => window.__myCallHelperScript!.hearing("quiet"));
          card = "status-quiet";
        } else if (state === "careful" || state === "careful-own-line") {
          if (state === "careful-own-line") await say(page, "You must keep this secret from your family.");
          await say(page, SAMPLE_LINES[1]);
          card = "status-careful";
          if (state === "careful-own-line") await expect(page.locator(".reason-why")).toHaveText("A trustworthy caller will not ask you to hide the call.");
        } else if (state === "stop" || state === "after-call") {
          await say(page, SAMPLE_LINES[4]);
          card = "status-stop";
          if (state === "after-call") {
            await expect(page.getByTestId("status-stop")).toBeVisible();
            // Hold the save's completion so the actual after-call card can be inspected.
            await page.evaluate(() => {
              const descriptor = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete")!;
              Object.defineProperty(IDBTransaction.prototype, "oncomplete", {
                configurable: true,
                get() { return descriptor.get!.call(this); },
                set(fn: ((this: IDBTransaction, event: Event) => unknown) | null) {
                  descriptor.set!.call(this, this.mode === "readwrite" && fn ? () => {} : fn);
                },
              });
            });
            await page.getByTestId("i-hung-up").click();
            card = "after-card";
          }
        } else if (state === "problem-c" || state === "problem-d") {
          await page.evaluate<void, "c" | "d">((kind) => window.__myCallHelperScript!.problem(kind), state === "problem-c" ? "c" : "d");
          card = state;
        } else if (state === "problem-f") {
          await page.evaluate(() => window.__myCallHelperScript!.micStopped());
          card = state;
        } else if (state === "stopped") {
          await page.evaluate(() => window.__myCallHelperScript!.closed());
          card = "session-stopped";
        }
      }
      await expect(page.getByTestId(card)).toBeVisible();
      await waitForHydration(page);
      await expect.poll(() => page.evaluate(() => document.documentElement.lang)).toBe(lang);
      for (const step of [0, 4]) {
        await page.evaluate((value) => { document.documentElement.dataset.textStep = String(value); }, step);
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const cell = `${lang} ${state} 390x844 ${100 + step * 25}%`;
        await checkRenderedFonts(page, cell);
        const stage = process.env.FONT_PROOF_STAGE;
        if (stage && lang === "en" && (state === "calm" || state === "careful")) {
          await page.screenshot({ path: `proof/410-listening-font/${stage}-${state}-390x844-${100 + step * 25}.png` });
        }
      }
    });
  }
}
