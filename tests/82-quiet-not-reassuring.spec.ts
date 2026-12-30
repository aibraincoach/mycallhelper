import { expect, test } from "./fixtures";
import path from "node:path";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor } from "./listening-script";
import { createHearingMonitor, QUIET_AFTER_MS, QUIET_CARD, type Hearing } from "../lib/listening/hearing";
import { stepsFor } from "../lib/listening/fit";

// Slice 57 (issue 178): the app never shows "No warning signs" while it can't hear the call.
// In calm, while hearing is "quiet", the status card is the designer's quiet card ("I can't hear
// the call"), in the problem card's neutral look: surface, ink edge, ink text; no green, no amber,
// no tick. The top line steps aside. Be careful,
// STOP and the problem card are unchanged. Quiet is forced through the scripted source's
// hearing() hook (lib/listening/scripted-listening.ts).

test.use({ allowedConsoleErrors: [/503|Service Unavailable/] });

type P = import("@playwright/test").Page;

async function setHearing(page: P, state: Hearing) {
  await page.evaluate((s) => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing(s), state);
}

async function frames(page: P) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

/** Calm with a note: the tip card is the one that shows (the "I said it" reminder is retired). */
async function toCalm(page: P) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("tip-card")).toBeVisible();
  await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
}

/** Measure the quiet card: colours, contrast, the fit, in the page. */
async function measureQuiet(page: P) {
  return page.evaluate(() => {
    const parse = (c: string) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const [r, g, b, a = "1"] = m[1].split(/[ ,/]+/).filter(Boolean);
      return { r: +r, g: +g, b: +b, a: +a };
    };
    const lum = (c: { r: number; g: number; b: number }) => {
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
    };
    const ratio = (x: string, y: string) => {
      const a = parse(x)!;
      const b = parse(y)!;
      const [l1, l2] = [lum(a), lum(b)].sort((p, q) => q - p);
      return (l1 + 0.05) / (l2 + 0.05);
    };
    /** The first opaque background at or above el. */
    const bgOf = (el: Element | null): string => {
      for (let e = el; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        const p = parse(c);
        if (p && p.a > 0) return c;
      }
      return "rgb(255, 255, 255)";
    };
    const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
    const advice = root.querySelector<HTMLElement>("[data-advice]")!;
    const card = root.querySelector<HTMLElement>('[data-testid="status-quiet"]')!;
    const fix = card.querySelector<HTMLElement>("p")!;
    const why = card.querySelector<HTMLElement>("p")!;
    const title = card.querySelector<HTMLElement>("h2")!;
    const cs = getComputedStyle(card);

    // The green tokens as this contrast mode resolves them.
    const probe = document.createElement("span");
    root.appendChild(probe);
    const tok = (v: string) => {
      probe.style.color = `var(${v})`;
      return getComputedStyle(probe).color;
    };
    const ink = tok("--c-ink");
    const edgeInk = tok("--color-text");
    const tokens = { muted: tok("--color-ink-muted") };
    const greens = ["--color-ok", "--color-ok-strong", "--color-ok-strong-text", "--color-ok-tint", "--color-ok-surface", "--color-careful-text", "--color-careful-bg", "--color-careful-border", "--color-careful-note"]
      .map((v) => {
        probe.style.color = `var(${v})`;
        return getComputedStyle(probe).color;
      })
      // Only the ones that are a hue here (high contrast maps the tints to white).
      .filter((c) => {
        const p = parse(c);
        return !!p && p.a > 0 && Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b) > 10;
      });
    probe.remove();
    const used: string[] = [];
    for (const el of [card, ...card.querySelectorAll<HTMLElement>("*")]) {
      const s = getComputedStyle(el);
      used.push(s.color, s.backgroundColor, s.borderTopColor, s.fill, s.stroke);
    }
    const r = card.getBoundingClientRect();
    const visibleText = root.innerText;
    const count = (hay: string, needle: string) => hay.split(needle).length - 1;
    return {
      greenUsed: used.filter((c) => greens.includes(c)),
      // Item 9: the title and the action in ink; the reason under them in the muted ink.
      inkText: [title, fix].map((el) => getComputedStyle(el).color === ink),
      mutedWhy: getComputedStyle(why).color === tokens.muted,
      inkEdge: cs.borderTopColor === edgeInk,
      ticks: card.querySelectorAll(".status-check").length,
      textRatio: Math.min(...[title, fix, why].map((el) => ratio(getComputedStyle(el).color, bgOf(card)))),
      edgeRatio: ratio(cs.borderTopColor, bgOf(card.parentElement)),
      edgeWidth: parseFloat(cs.borderTopWidth),
      lineFont: Math.min(parseFloat(getComputedStyle(fix).fontSize), parseFloat(getComputedStyle(title).fontSize)),
      adviceFont: parseFloat(getComputedStyle(advice).fontSize),
      noWarning: /No warning signs/.test(visibleText),
      sentenceCount: count(visibleText.replace(/\s+/g, " "), "I can't hear the call"),
      cardIn: r.top >= 0 && r.bottom <= window.innerHeight + 0.5 && r.left >= 0 && r.right <= window.innerWidth + 0.5,
      pageScroll: document.documentElement.scrollHeight - window.innerHeight,
      screen: { ch: root.clientHeight, sh: root.scrollHeight, cw: root.clientWidth, sw: root.scrollWidth },
      advice: { ch: advice.clientHeight, sh: advice.scrollHeight },
      innerScroll: [...advice.querySelectorAll<HTMLElement>("*")]
        .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)
        .map((el) => el.className),
      clippedSideways: [...card.querySelectorAll<HTMLElement>("*")].filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1).length,
      drops: root.dataset.drops ?? "",
      fits: root.dataset.fits ?? "",
    };
  });
}

const VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 360, height: 700 },
];
/** Issue 197: a tablet and a laptop (the wide fit steps, rendered), at 100%. */
const WIDE_VIEWPORTS = [
  { width: 820, height: 1180 },
  { width: 1280, height: 800 },
];
const CELLS = [
  ...VIEWPORTS.flatMap((vp) => [0, 4].map((textStep) => ({ vp, textStep }))),
  ...WIDE_VIEWPORTS.map((vp) => ({ vp, textStep: 0 })),
];

test("fit steps while quiet: only the 'Hang up if...' card; never the notes or a word of the card", () => {
  expect(stepsFor("ok", "phone", false, false, true).map((s) => s.cls)).toEqual(["drop-reference"]);
  const wide = ["short-reference", "drop-reference"];
  expect(stepsFor("ok", "stacked", false, false, true).map((s) => s.cls)).toEqual(wide);
  expect(stepsFor("ok", "wide", false, false, true).map((s) => s.cls)).toEqual(wide);
  // A problem still wins over quiet.
  expect(stepsFor("ok", "phone", false, true, true)).toEqual(stepsFor("ok", "phone", false, true));
});

test("issue 197: a reconnect's hearing monitor starts from the screen's state, never reset to 'hearing'", () => {
  const SOUND = 1;
  const SILENCE = 0;
  // Seeded quiet (the screen says "I can't hear the call"): silence reports nothing, so no
  // "I can hear the call" in a silent room; the first sound reports "hearing".
  const quiet = createHearingMonitor(50_000, { initial: "quiet" });
  for (let t = 50_000; t <= 80_000; t += 500) expect(quiet.change(SILENCE, t), `silence at ${t}`).toBeNull();
  expect(quiet.change(SOUND, 80_500)).toBe("hearing");
  expect(quiet.change(SOUND, 81_000)).toBeNull();
  expect(quiet.change(SILENCE, 81_000 + QUIET_AFTER_MS - 1)).toBeNull();
  expect(quiet.change(SILENCE, 81_000 + QUIET_AFTER_MS)).toBe("quiet");
  // Seeded quiet with sound at once: "hearing" on the first reading (the desync in issue 197).
  expect(createHearingMonitor(0, { initial: "quiet" }).change(SOUND, 0)).toBe("hearing");
  // Seeded hearing (and unseeded, the first connect): as before, quiet only after 10 s.
  for (const m of [createHearingMonitor(0, { initial: "hearing" }), createHearingMonitor(0)]) {
    expect(m.change(SILENCE, QUIET_AFTER_MS - 1)).toBeNull();
    expect(m.change(SILENCE, QUIET_AFTER_MS)).toBe("quiet");
  }
  // The sample's playback stays pinned to hearing whatever the seed.
  expect(createHearingMonitor(0, { initial: "quiet", pinHearing: true }).change(SILENCE, 0)).toBe("hearing");
});

test.describe("calm + quiet: the quiet card, never 'No warning signs'", () => {
  for (const { vp, textStep } of CELLS)
    for (const contrast of ["normal", "high"] as const) {
      const id = `${vp.width}x${vp.height}-${textStep ? 200 : 100}-${contrast}`;
      test(id, async ({ page }) => {
        await page.setViewportSize(vp);
        await seedSettings(page, { textStep, contrast });
        await toCalm(page);

        await frames(page);
        // The calm card's own fit before quiet (320x568 at 200% doesn't fit on main either).
        const calmFits = await page.getByTestId("listening").getAttribute("data-bar-fit");
        await setHearing(page, "quiet");
        const card = page.getByTestId("status-quiet");
        await expect(card).toBeVisible();
        await expect(card.getByRole("heading")).toHaveText(QUIET_CARD.title);
        await expect(card.locator("p")).toHaveText(`Please turn up your phone's speaker or move the phone closer. ${QUIET_CARD.why}`);
        await expect(card.getByRole("heading")).toBeVisible();
        await expect(page.getByTestId("status-ok")).toHaveCount(0);
        await expect(page.getByTestId("hearing-line")).toBeHidden();
        await expect(page.getByText(/No warning signs/)).toHaveCount(0);
        await frames(page);
        const m = await measureQuiet(page);
        const board = (vp.width === 390 && textStep === 0) || (vp.width === 360 && textStep === 4) || vp.width >= 820;
        await page.screenshot({
          path: board ? path.join(__dirname, "..", "proof", "quiet-not-reassuring", `${id}.png`) : proofPath(`82-quiet-${id}.png`),
        });
        console.log(`82 ${id} | drops: ${m.drops || "none"} | fits ${m.fits} | text ${m.textRatio.toFixed(2)} | edge ${m.edgeRatio.toFixed(2)} | font ${m.lineFont}/${m.adviceFont}`);

        // Issue 432: the whole text, in every cell. Where it doesn't fit, the card scrolls with "More below".
        await expect(card.locator("p")).toBeVisible();
        await expect(card.locator("p")).toBeVisible();
        // "More below" only: "Notes below" can show while the card itself fits (issue 465).
        const more = page.getByTestId("more-below");
        const body = page.locator("[data-listening-body]");
        const statusScroll = page.locator(".v5-status-scroll");
        const owner = vp.width >= 1024 ? statusScroll : body;
        const clipped = await card.evaluate(el => {
          const parent = el.closest(".v5-status-scroll")!;
          const body = el.closest("[data-listening-body]")!;
          return el.getBoundingClientRect().bottom > Math.min(body.getBoundingClientRect().bottom, getComputedStyle(parent).overflowY === "auto" ? parent.getBoundingClientRect().bottom : Infinity) + 1;
        });
        if (clipped) await expect(more).toBeVisible();
        const fix = card.locator("p");
        await fix.scrollIntoViewIfNeeded();
        await expect(fix).toBeInViewport();
        await expect(fix).toContainText(QUIET_CARD.why);
        await expect(card.getByTestId("quiet-more-help")).toBeVisible();
        expect(m.noWarning).toBe(false);
        expect(m.sentenceCount).toBe(1);
        expect(m.greenUsed).toEqual([]);
        expect(m.inkText).toEqual([true, true]);
        expect(m.textRatio).toBeGreaterThanOrEqual(4.5);
        expect(m.pageScroll).toBeLessThanOrEqual(1);
        expect(m.screen.sw).toBeLessThanOrEqual(m.screen.cw + 1);
        expect(m.innerScroll).toEqual([]);
        expect(await card.evaluate(el => {
          const bounds = el.getBoundingClientRect();
          const range = document.createRange();
          return [...el.querySelectorAll("p,h2,button")].flatMap(node => {
            range.selectNodeContents(node);
            return [...range.getClientRects()].filter(rect => rect.left < bounds.left - 1 || rect.right > bounds.right + 1);
          }).length;
        })).toBe(0);
        await owner.evaluate(el => el.scrollTop = 0);

        // Sound back: the quiet card goes; on tall screens the calm status chip shows.
        await setHearing(page, "hearing");
        await expect(page.getByTestId("status-quiet")).toHaveCount(0);
        if (vp.height >= 701) {
          await expect(page.getByTestId("tip-card")).toBeVisible();
          await expect(page.getByTestId("tip-card")).toContainText("No warning signs");
        }
        await frames(page);
        expect(await page.getByTestId("listening").getAttribute("data-bar-fit"), "the calm screen is laid out as it was before quiet").toBe(calmFits);
        console.log(`82 ${id} calm fits (before and after quiet): ${calmFits}`);
      });
    }
});

test("quiet then hearing at 390x844: the 'No warning signs' status chip is back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await toCalm(page);
  await setHearing(page, "quiet");
  await expect(page.getByTestId("status-quiet")).toBeVisible();
  await expect(page.getByTestId("tip-card")).toHaveCount(0);
  await setHearing(page, "hearing");
  await expect(page.getByTestId("tip-card")).toBeVisible();
  await expect(page.getByTestId("tip-card")).toContainText("No warning signs");
});

/** The status block's markup and size, to compare with and without quiet. */
async function statusBlock(page: P, testId: string) {
  await frames(page);
  return page.getByTestId(testId).evaluate((e) => {
    const block = e as HTMLElement;
    const r = block.getBoundingClientRect();
    return { html: block.outerHTML, width: Math.round(r.width), height: Math.round(r.height) };
  });
}

test.describe("Be careful and STOP are unchanged by quiet", () => {
  for (const level of ["careful", "stop"] as const)
    for (const contrast of ["normal", "high"] as const) {
      test(`${level} ${contrast}`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await seedSettings(page, { textStep: 0, contrast });
        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        const lines = level === "careful" ? SAMPLE_LINES.slice(0, 2) : SAMPLE_LINES;
        for (const line of lines) await say(page, line);
        const testId = level === "careful" ? "status-careful" : "status-stop";
        await expect(page.getByTestId(testId)).toBeVisible({ timeout: 10_000 });
        if (level === "careful") await expect(page.getByTestId("reason")).toBeVisible();
        // STOP: let the helper email settle (sending, then sent) so only quiet changes between the two.
        if (level === "stop") {
          await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah", { timeout: 10_000 });
        }
        const before = await statusBlock(page, testId);

        await setHearing(page, "quiet");
        await expect(page.getByTestId(testId)).toBeVisible();
        await expect(page.getByTestId("status-quiet")).toHaveCount(0);
        const after = await statusBlock(page, testId);
        expect(after).toEqual(before);
      });
    }
});

test("problem + quiet: the problem card shows, not the quiet card", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calmReply: ReplyFor = () => ({ level: "ok", notes: SAMPLE_NOTES.slice(0, 4) });
  await routeChecks(page, calmReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10_000 });
  await page.route("**/api/check", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "unavailable" }) }));
  await say(page, SAMPLE_LINES[1]);
  const problem = page.getByTestId("problem-d");
  await expect(problem).toBeVisible({ timeout: 10_000 });
  const before = await statusBlock(page, "problem-d");
  await setHearing(page, "quiet");
  await expect(problem).toBeVisible();
  await expect(page.getByTestId("status-quiet")).toHaveCount(0);
  await expect(page.getByTestId("status-ok")).toHaveCount(0);
  await expect(page.getByText(/No warning signs/)).toHaveCount(0);
  expect(await statusBlock(page, "problem-d")).toEqual(before);
});
