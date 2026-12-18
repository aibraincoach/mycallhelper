import { expect, test } from "./fixtures";
import path from "node:path";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor } from "./listening-script";
import { createHearingMonitor, HEARING_COPY, QUIET_AFTER_MS, QUIET_CARD, type Hearing } from "../lib/listening/hearing";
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

/** Calm with a note, the reminder already said (so the green card is the one that shows). */
async function toCalm(page: P) {
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await expect(page.getByTestId("note").first()).toBeVisible({ timeout: 10_000 });
  const saidIt = page.getByRole("button", { name: "I said it" });
  await expect(saidIt).toBeVisible();
  await saidIt.click();
  await expect(page.getByTestId("status-ok")).toBeVisible();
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
    const line = card.querySelector<HTMLElement>(".status-quiet-text")!;
    const title = card.querySelector<HTMLElement>(".problem-title")!;
    const cs = getComputedStyle(card);

    // The green tokens as this contrast mode resolves them.
    const probe = document.createElement("span");
    root.appendChild(probe);
    const tok = (v: string) => {
      probe.style.color = `var(${v})`;
      return getComputedStyle(probe).color;
    };
    const ink = tok("--color-text");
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
      inkText: getComputedStyle(line).color === ink && getComputedStyle(title).color === ink,
      inkEdge: cs.borderTopColor === ink,
      ticks: card.querySelectorAll(".status-check").length,
      textRatio: ratio(getComputedStyle(line).color, bgOf(card)),
      edgeRatio: ratio(cs.borderTopColor, bgOf(card.parentElement)),
      edgeWidth: parseFloat(cs.borderTopWidth),
      lineFont: Math.min(parseFloat(getComputedStyle(line).fontSize), parseFloat(getComputedStyle(title).fontSize)),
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

test("fit steps while quiet: the 'Hang up if...' card, then (phone) Notes, then the text; never the heading", () => {
  expect(stepsFor("ok", "phone", false, false, true).map((s) => s.cls)).toEqual(["drop-reference", "drop-notes", "short-quiet", "drop-quiet-text"]);
  const wide = ["short-reference", "drop-reference", "short-quiet", "drop-quiet-text"];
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
        const calmFits = await page.getByTestId("listening").getAttribute("data-fits");
        await setHearing(page, "quiet");
        const card = page.getByTestId("status-quiet");
        await expect(card).toBeVisible();
        await expect(card.getByRole("heading")).toHaveText(QUIET_CARD.title);
        await expect(card.locator(".status-quiet-text")).toHaveText(QUIET_CARD.text);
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

        const quietDrops = m.drops.split(" ").filter((d) => d === "short-quiet" || d === "drop-quiet-text");
        const fixShown = await card.locator(".status-quiet-fix").isVisible();
        const whyShown = await card.locator(".status-quiet-why").isVisible();
        console.log(`82 ${id} quiet text | fix ${fixShown} | why ${whyShown} | steps ${quietDrops.join(" ") || "none"}`);
        if (textStep === 0 || vp.width === 390) {
          // PM ruling 05:55Z: the whole text at 100% and on a 390x844 phone.
          expect(quietDrops, "the whole text shows").toEqual([]);
          expect(fixShown && whyShown).toBe(true);
        } else {
          // At 200% on smaller phones: the heading and the action ("Turn up..."); the second
          // sentence may go. Issue 197: checked in every such cell, never skipped; the last
          // resort (the whole text going) does not happen in any of them.
          expect(quietDrops, "the last resort is not needed").not.toContain("drop-quiet-text");
          expect(fixShown, '"Turn up..." stays').toBe(true);
        }
        // The action sentence is visible and whole in every cell: its exact words, inside
        // the card and the screen, nothing cut off.
        const fix = card.locator(".status-quiet-fix");
        await expect(fix).toBeVisible();
        await expect(fix).toHaveText(QUIET_CARD.fix);
        const fixBox = await fix.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const c = el.closest('[data-testid="status-quiet"]')!.getBoundingClientRect();
          const p = el.parentElement!;
          return {
            inCard: r.top >= c.top - 0.5 && r.bottom <= c.bottom + 0.5 && r.left >= c.left - 0.5 && r.right <= c.right + 0.5,
            inScreen: r.top >= 0 && r.bottom <= window.innerHeight + 0.5,
            clipped: p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1,
            text: (el as HTMLElement).innerText.replace(/\s+/g, " ").trim(),
          };
        });
        expect(fixBox.text, "the rendered sentence, whole").toBe(QUIET_CARD.fix);
        expect(fixBox.inCard, '"Turn up..." inside the card').toBe(true);
        expect(fixBox.inScreen, '"Turn up..." inside the screen').toBe(true);
        expect(fixBox.clipped, '"Turn up..." not cut off').toBe(false);
        expect(m.noWarning, '"No warning signs" is nowhere in the visible text').toBe(false);
        expect(m.sentenceCount, '"I can\'t hear the call" shows once').toBe(1);
        expect(m.greenUsed, "no green or amber in the card").toEqual([]);
        expect(m.inkText, "ink text").toBe(true);
        expect(m.inkEdge, "ink edge").toBe(true);
        expect(m.ticks, "no tick").toBe(0);
        expect(m.textRatio, "text 7:1").toBeGreaterThanOrEqual(7);
        expect(m.edgeRatio, "edge 3:1").toBeGreaterThanOrEqual(3);
        expect(m.edgeWidth).toBeGreaterThanOrEqual(contrast === "high" ? 3 : 2);
        expect(m.lineFont, "never smaller than the advice text").toBeGreaterThanOrEqual(m.adviceFont);
        expect(m.cardIn, "the card is inside the screen").toBe(true);
        expect(m.pageScroll, "the page does not scroll").toBeLessThanOrEqual(1);
        expect(m.screen.sh, "nothing cut off").toBeLessThanOrEqual(m.screen.ch + 1);
        expect(m.screen.sw).toBeLessThanOrEqual(m.screen.cw + 1);
        expect(m.advice.sh, "the advice does not scroll").toBeLessThanOrEqual(m.advice.ch + 1);
        expect(m.innerScroll, "nothing in the advice scrolls inside itself").toEqual([]);
        expect(m.clippedSideways).toBe(0);
        expect(m.fits).toBe("true");

        // Sound back: the green card returns as it is today, and the top line with it.
        await setHearing(page, "hearing");
        await expect(page.getByTestId("status-ok")).toBeVisible();
        await expect(page.getByTestId("status-ok")).toContainText("No warning signs");
        await expect(page.getByTestId("status-quiet")).toHaveCount(0);
        await expect(page.getByTestId("hearing-line")).toHaveText(HEARING_COPY.hearing);
        await expect(page.getByTestId("hearing-line")).toBeVisible();
        await frames(page);
        expect(await page.getByTestId("listening").getAttribute("data-fits"), "the calm card fits as it did before quiet").toBe(calmFits);
        console.log(`82 ${id} calm card fits (before and after quiet): ${calmFits}`);
      });
    }
});

test("quiet then hearing at 390x844: 'No warning signs so far' is back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await toCalm(page);
  await setHearing(page, "quiet");
  await expect(page.getByTestId("status-quiet")).toBeVisible();
  await setHearing(page, "hearing");
  await expect(page.getByTestId("status-ok").getByText("No warning signs so far")).toBeVisible();
});

/** The status block's markup and size, to compare with and without quiet. */
async function statusBlock(page: P) {
  await frames(page);
  return page.evaluate(() => {
    const block = document.querySelector<HTMLElement>("[data-status-block]")!;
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
          await expect(page.getByTestId("stop-email-status")).toBeAttached({ timeout: 10_000 });
          await expect(page.locator(".stop-email-pending")).toHaveCount(0, { timeout: 10_000 });
        }
        const before = await statusBlock(page);

        await setHearing(page, "quiet");
        await expect(page.getByTestId("hearing-line")).toHaveAttribute("data-state", "quiet");
        await expect(page.getByTestId(testId)).toBeVisible();
        await expect(page.getByTestId("status-quiet")).toHaveCount(0);
        const after = await statusBlock(page);
        expect(after).toEqual(before);
        // The top line keeps today's behaviour there: the amber sentence (unless the fit dropped it).
        const drops = (await page.getByTestId("listening").getAttribute("data-drops")) ?? "";
        if (!drops.includes("drop-hearing")) await expect(page.getByTestId("hearing-line")).toHaveText(HEARING_COPY.quiet);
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
  const before = await statusBlock(page);
  await setHearing(page, "quiet");
  await expect(page.getByTestId("hearing-line")).toHaveAttribute("data-state", "quiet");
  await expect(problem).toBeVisible();
  await expect(page.getByTestId("status-quiet")).toHaveCount(0);
  await expect(page.getByTestId("status-ok")).toHaveCount(0);
  await expect(page.getByText(/No warning signs/)).toHaveCount(0);
  expect(await statusBlock(page)).toEqual(before);
});
