import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration, writeProofText } from "./helpers";
import { clippedText, midWordBreaksIntl, previewLang, SARAH_PHONE, seed, seededCalls } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say } from "./listening-script";
import { messages } from "../lib/i18n";

// Slice 49 (issue 14), phase (b): French and Spanish run longer than English. Packet §0
// still holds: nothing cut, STOP (ARRÊT / ALTO) and its lines fit, no mid-word breaks,
// and text never shrinks (no new drop steps; the existing ladder in fit.ts runs on the
// dictionary's words). Cells: 320x568, 360x640, 390x844 and iPad portrait, at
// 100/150/175/200%, both contrasts.
//   - listening: calm with the reminder, calm after "I said it", Be careful, STOP;
//   - listening with problem d (the longest c/d text);
//   - pages: Welcome (first visit), My calls (helper line, the calls), the STOP summary.
// A failing cell is a finding to report with its measurement (never fixed by shrinking);
// known ones are marked test.fail citing issue 14.

const SIZES = [
  { name: "phone-320", width: 320, height: 568 },
  { name: "phone-360", width: 360, height: 640 },
  { name: "phone-390", width: 390, height: 844 },
  { name: "ipad-portrait", width: 820, height: 1180 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0 },
  { pct: 150, textStep: 2 },
  { pct: 175, textStep: 3 },
  { pct: 200, textStep: 4 },
] as const;
const CONTRASTS = ["normal", "high"] as const;

/** Cells that fail today: id -> the finding (issue 14). Filled from the first run's measurements. */
const KNOWN_FAILURES: Record<string, string> = {};

type ListeningMeasure = {
  screen: { cw: number; ch: number; sw: number; sh: number };
  advice: { ch: number; sh: number };
  fits: string;
  drops: string;
  docOverflowX: number;
  pills: Array<{ text: string; h: number; lineH: number; out: number }>;
  stopWord: { sw: number; cw: number; right: number; adviceRight: number; font: string } | null;
  /** The top bar: the pill and "Stop listening" must not overlap, and the pill must not be cut. */
  bar: { overlap: number; pillCut: number };
};

async function measureListening(page: Page): Promise<ListeningMeasure> {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return page.evaluate(() => {
    const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
    const advice = root.querySelector<HTMLElement>("[data-advice]")!;
    const word = root.querySelector<HTMLElement>(".stop-word");
    const a = advice.getBoundingClientRect();
    return {
      screen: { cw: root.clientWidth, ch: root.clientHeight, sw: root.scrollWidth, sh: root.scrollHeight },
      advice: { ch: advice.clientHeight, sh: advice.scrollHeight },
      fits: root.dataset.fits ?? "",
      drops: root.dataset.drops ?? "",
      docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
      pills: [...root.querySelectorAll<HTMLElement>(".tab-pill")]
        .filter((el) => el.getBoundingClientRect().height > 0)
        .map((el) => {
          const notes = el.closest<HTMLElement>("[data-notes]")!.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          return { text: el.innerText, h: r.height, lineH: parseFloat(getComputedStyle(el).fontSize) * 1.6, out: Math.max(0, r.right - notes.right, notes.left - r.left) };
        }),
      bar: (() => {
        const pill = document.querySelector<HTMLElement>('[data-testid="listening-pill"]');
        const stop = document.querySelector<HTMLElement>('[data-testid="stop-listening"]');
        if (!pill) return { overlap: 0, pillCut: 0 };
        const p = pill.getBoundingClientRect();
        const s = stop?.getBoundingClientRect();
        const overlap = s && s.width > 0 && s.top < p.bottom && s.bottom > p.top ? Math.max(0, p.right - s.left) : 0;
        return { overlap, pillCut: Math.max(0, pill.scrollWidth - pill.clientWidth) };
      })(),
      stopWord:
        word && word.getBoundingClientRect().height > 0
          ? { sw: word.scrollWidth, cw: word.clientWidth, right: word.getBoundingClientRect().right, adviceRight: a.right, font: getComputedStyle(word).fontSize }
          : null,
    };
  });
}

function listeningFailures(state: string, m: ListeningMeasure, breaks: string[]): string[] {
  const f: string[] = [];
  if (m.screen.sh > m.screen.ch + 1 || m.screen.sw > m.screen.cw + 1) f.push(`${state}: screen clipped, content ${m.screen.sw}x${m.screen.sh} in ${m.screen.cw}x${m.screen.ch}`);
  if (m.advice.sh > m.advice.ch + 1) f.push(`${state}: advice needs scrolling, ${m.advice.sh}px in ${m.advice.ch}px (${m.advice.sh - m.advice.ch}px over)`);
  if (m.fits === "false") f.push(`${state}: still overflows after every drop step (${m.drops})`);
  if (m.docOverflowX > 0) f.push(`${state}: page scrolls sideways by ${m.docOverflowX}px`);
  for (const p of m.pills) {
    if (p.h > Math.max(44, p.lineH) + 1) f.push(`${state}: Notes pill "${p.text}" wraps (${Math.round(p.h)}px tall)`);
    if (p.out > 0.5) f.push(`${state}: Notes pill "${p.text}" sticks out of Notes by ${Math.round(p.out)}px`);
  }
  if (m.stopWord && (m.stopWord.sw > m.stopWord.cw + 1 || m.stopWord.right > m.stopWord.adviceRight + 0.5))
    f.push(`${state}: the STOP word overflows (${m.stopWord.sw}px in ${m.stopWord.cw}px, right ${Math.round(m.stopWord.right)} vs panel ${Math.round(m.stopWord.adviceRight)})`);
  if (m.bar.overlap > 0.5) f.push(`${state}: "Stop listening" overlaps the listening pill by ${Math.round(m.bar.overlap)}px`);
  if (m.bar.pillCut > 1) f.push(`${state}: the listening pill is cut by ${m.bar.pillCut}px`);
  if (breaks.length) f.push(`${state}: mid-word breaks ${breaks.join(", ")}`);
  return f;
}

async function stopLinesShown(page: Page): Promise<string[]> {
  const f: string[] = [];
  for (const [what, loc] of [
    ["the STOP word", page.locator(".stop-word")],
    ["Hang up", page.locator(".stop-line").first()],
    ["I hung up", page.getByTestId("i-hung-up")],
    ["the helper's number", page.getByText("416-555-0123")],
    ["This is a false alarm", page.getByTestId("false-alarm")],
  ] as const) {
    if (!(await loc.isVisible())) f.push(`stop: never-dropped line missing: ${what}`);
  }
  return f;
}

async function pageFailures(page: Page, name: string): Promise<string[]> {
  const f: string[] = [];
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflowX > 0) f.push(`${name}: page scrolls sideways by ${overflowX}px`);
  const clipped = await clippedText(page);
  if (clipped.length) f.push(`${name}: text cut off sideways: ${clipped.join("; ")}`);
  const breaks = await midWordBreaksIntl(page);
  if (breaks.length) f.push(`${name}: mid-word breaks ${breaks.join(", ")}`);
  return f;
}

// The English control: the same checks on the phones in normal contrast, so a cell that
// also fails in English is told apart from one French or Spanish makes fail.
const CELLS = [
  ...(["fr", "es"] as const).flatMap((lang) => SIZES.flatMap((size) => STEPS.flatMap((step) => CONTRASTS.map((contrast) => ({ lang, size, step, contrast }))))),
  ...SIZES.filter((s) => s.name.startsWith("phone")).flatMap((size) => STEPS.map((step) => ({ lang: "en" as const, size, step, contrast: "normal" as const }))),
];

for (const { lang, size, step, contrast } of CELLS) {
  {
        const cell = `${lang}-${size.name}-${step.pct}-${contrast === "high" ? "on" : "off"}`;
        const record = (kind: string, failures: string[], notes: string) =>
          writeProofText(`49b-fit/${kind}-${cell}.txt`, `${kind} ${cell}: ${failures.length ? "FAIL" : "ok"}; ${notes}${failures.length ? `\n  ${failures.join("\n  ")}` : ""}`);

        test.describe(cell, () => {
          test.use({ returningVisitor: true });
          test.beforeEach(async ({ page }) => {
            await page.setViewportSize({ width: size.width, height: size.height });
            await seedSettings(page, { textStep: step.textStep, contrast });
            await previewLang(page, lang);
          });

          test(`listening ${cell}`, async ({ page }) => {
            const id = `listening-${cell}`;
            if (KNOWN_FAILURES[id]) test.fail(true, KNOWN_FAILURES[id]);
            const t = messages(lang);
            await routeChecks(page, sampleReply);
            await openScripted(page, { helper: SARAH_PHONE });
            const failures: string[] = [];
            const notes: string[] = [];
            const check = async (state: string) => {
              const m = await measureListening(page);
              notes.push(`${state} drops "${m.drops}" advice ${m.advice.ch}/${m.advice.sh}${m.stopWord ? ` word ${m.stopWord.sw}/${m.stopWord.cw}` : ""}`);
              failures.push(...listeningFailures(state, m, await midWordBreaksIntl(page)));
              await page.screenshot({ path: proofPath(`49b-fit/${state}-${cell}.png`) });
            };
            await say(page, SAMPLE_LINES[0]);
            await expect(page.getByTestId("recording-reminder")).toBeVisible();
            // Designer ruling 16:35Z: on small phones at 175%+ the Notes may shrink to their tabs
            // row while the advice needs the room; the notes keep being written (attached).
            await page.getByTestId("note").first().waitFor({ state: "attached" });
            await check("calm-reminder");
            await page.getByRole("button", { name: t.listening.advice.saidIt }).click();
            await expect(page.getByTestId("status-ok")).toBeVisible();
            // Calm without the reminder is not affected: the Notes are back.
            await expect(page.getByTestId("note-scroll")).toBeVisible();
            await check("calm-said");
            await say(page, SAMPLE_LINES[1]);
            await expect(page.getByTestId("status-careful")).toBeVisible();
            if (!(await page.getByTestId("status-careful").getByText(t.listening.advice.careful.title, { exact: true }).isVisible()))
              failures.push("careful: the Be careful title is not visible");
            await check("careful");
            for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
            await expect(page.getByTestId("status-stop")).toBeVisible();
            await expect(page.locator(".stop-word")).toHaveText(t.listening.advice.stop.word);
            await page.waitForTimeout(300);
            await check("stop");
            failures.push(...(await stopLinesShown(page)));
            record("listening", failures, notes.join("; "));
            expect(failures, id).toEqual([]);
          });

          test(`listening problem ${cell}`, async ({ page }) => {
            const id = `problem-${cell}`;
            if (KNOWN_FAILURES[id]) test.fail(true, KNOWN_FAILURES[id]);
            await routeChecks(page, sampleReply);
            await openScripted(page, { helper: SARAH_PHONE });
            await say(page, SAMPLE_LINES[0]);
            await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: string): void } }).__myCallHelperScript.problem("d"));
            await page.getByTestId("problem-d").waitFor();
            const m = await measureListening(page);
            // Issue 444: the notes stay after the card, so the screen may scroll. The rule for the
            // card (issue 432): every word shows above the bar, or the "More below" pill says so.
            const own = { ...m, advice: { ch: 0, sh: 0 }, fits: "true" };
            const failures = listeningFailures("problem-d", own, await midWordBreaksIntl(page));
            const card = await page.getByTestId("problem-d").evaluate((el) => {
              const range = document.createRange();
              const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
              let end = 0;
              for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                if (!n.textContent?.trim()) continue;
                range.selectNodeContents(n);
                for (const box of range.getClientRects()) if (box.width > 2) end = Math.max(end, box.bottom);
              }
              const bar = document.querySelector('[data-testid="listen-bar"]')?.getBoundingClientRect().top ?? window.innerHeight;
              return { hidden: end - Math.min(bar, window.innerHeight), more: !!document.querySelector('[data-testid="more-below"][data-shown="true"][data-kind="card"]') };
            });
            if (card.hidden > 1 && !card.more) failures.push(`problem-d: ${Math.round(card.hidden)}px of the card's words are out of view with no "More below"`);
            await page.screenshot({ path: proofPath(`49b-fit/problem-d-${cell}.png`) });
            record("problem", failures, `drops "${m.drops}" advice ${m.advice.ch}/${m.advice.sh}`);
            expect(failures, id).toEqual([]);
          });

          test(`pages ${cell}`, async ({ page }) => {
            const id = `pages-${cell}`;
            if (KNOWN_FAILURES[id]) test.fail(true, KNOWN_FAILURES[id]);
            const failures: string[] = [];
            const c = seededCalls(lang);
            // My calls with the helper line ("Su persona de confianza:") and the calls.
            await seed(page, { helper: SARAH_PHONE, calls: [c.stop, c.careful, c.ok] });
            await page.goto(MY_CALLS);
            await waitForHydration(page);
            await page.getByTestId("call-list").waitFor();
            await expect(page.locator("html")).toHaveAttribute("lang", lang);
            failures.push(...(await pageFailures(page, "my-calls")));
            await page.screenshot({ path: proofPath(`49b-fit/my-calls-${cell}.png`), fullPage: true });
            // The STOP summary ("Alerte à la fraude." / "Alerta de estafa.", the emailed line).
            await page.goto(`${APP}call?id=${c.stop.id}`);
            await waitForHydration(page);
            await page.getByTestId("verdict-card").waitFor();
            await expect(page.locator("html")).toHaveAttribute("lang", lang);
            failures.push(...(await pageFailures(page, "summary-stop")));
            await page.screenshot({ path: proofPath(`49b-fit/summary-stop-${cell}.png`), fullPage: true });
            // Welcome in edit mode (every field and the long notes).
            await page.goto(`${APP}welcome?mode=edit`);
            await waitForHydration(page);
            await expect(page.locator("html")).toHaveAttribute("lang", lang);
            failures.push(...(await pageFailures(page, "welcome")));
            await page.screenshot({ path: proofPath(`49b-fit/welcome-${cell}.png`), fullPage: true });
            // My calls with no helper ("No ha agregado ninguna persona de confianza.").
            await page.evaluate(async () => {
              const db = (window as unknown as { __myCallHelperDb: { clearHelper(): Promise<void> } }).__myCallHelperDb;
              await db.clearHelper();
            });
            await page.goto(MY_CALLS);
            await waitForHydration(page);
            await expect(page.locator("html")).toHaveAttribute("lang", lang);
            failures.push(...(await pageFailures(page, "my-calls-no-helper")));
            record("pages", failures, "my-calls, summary-stop, welcome, my-calls-no-helper");
            expect(failures, id).toEqual([]);
          });
        });
      }
}
