import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration, writeProofText } from "./helpers";
import { clippedText, midWordBreaksIntl, previewLang, SARAH_PHONE, seed, seededCalls } from "./i18n-helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, say, settledCallPress } from "./listening-script";
import { messages } from "../lib/i18n";

// Slice 49 (issue 14), phase (b): French and Spanish run longer than English. Packet §0
// still holds: nothing cut, STOP (ARRÊT / ALTO) and its lines fit, no mid-word breaks,
// and text never shrinks (no new drop steps; the existing ladder in fit.ts runs on the
// dictionary's words). Cells: 320x568, 360x640, 390x844 and iPad portrait, at
// 100/150/175/200%, both contrasts.
//   - listening: "Say this first", calm after "I said it", Be careful, STOP. Every word stays inside its card or button, and what
//     doesn't fit above the bar scrolls with the "More below" pill (issues 413 and 432);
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
  drops: string;
  barFit: string;
  /** How far the card's last words end below the bar, and whether the pill says so. */
  hidden: number;
  pill: boolean;
  /** Words past the side of their own card or button. */
  outside: string[];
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
    const advice = root.querySelector<HTMLElement>("[data-testid=\"advice\"]")!;
    const word = root.querySelector<HTMLElement>(".v5-stop-word");
    const a = advice.getBoundingClientRect();
    const card = root.querySelector<HTMLElement>('[data-testid="recording-reminder"], [data-testid="tip-card"], [data-testid="status-careful"], [data-testid="status-stop"], [data-testid^="problem-"]')!;
    const rects = (el: Element) => {
      const out: Array<{ text: string; r: DOMRect }> = [];
      const range = document.createRange();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.trim()) continue;
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.width > 2) out.push({ text: n.textContent.trim().slice(0, 40), r });
      }
      return out;
    };
    const barEl = document.querySelector('[data-testid="listen-bar"]');
    const body=root.querySelector("[data-listening-body]")!.getBoundingClientRect();
    const status=root.querySelector(".v5-status-scroll")!.getBoundingClientRect();
    const barTop = Math.min(body.bottom,status.bottom,window.innerHeight);
    const boxes = [card, ...document.querySelectorAll<HTMLElement>('[data-testid="listen-bar"] :is(button, a), [data-testid="top-bar"] button')].filter((b) => b.getBoundingClientRect().height > 0);
    const outside = new Set<string>();
    for (const box of boxes) {
      const b = box.getBoundingClientRect();
      for (const { text, r } of rects(box)) if (r.right > b.right + 0.5 || r.left < b.left - 0.5) outside.add(`"${text}" by ${Math.ceil(Math.max(r.right - b.right, b.left - r.left))}px`);
    }
    return {
      barFit: root.dataset.barFit ?? "",
      hidden: Math.max(...rects(card).map(({ r }) => r.bottom)) - barTop,
      pill: !!document.querySelector('[data-testid="more-below"]'),
      outside: [...outside],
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
  if (m.hidden > 1 && !m.pill) f.push(`${state}: ${Math.round(m.hidden)}px of words are under the bar with no "More below" (${m.barFit || "no rule"})`);
  if (m.outside.length) f.push(`${state}: words outside their box: ${m.outside.join(", ")}`);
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
    ["the STOP word", page.locator(".v5-stop-word")],
    ["Hang up", page.locator(".v5-stop-hangup").first()],
    ["I hung up", page.getByTestId("i-hung-up")],
    ["Call the helper", page.getByTestId("stop-call")],
    ["This is a false alarm", page.getByTestId("false-alarm")],
  ] as const) {
    if (!(await loc.isVisible())) f.push(`stop: never-dropped line missing: ${what}`);
  }
  return f;
}

async function pageFailures(page: Page, name: string): Promise<string[]> {
  const f: string[] = [];
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflowX > 0) {
    const outside=await page.evaluate(()=>[...document.querySelectorAll("body *")].map(el=>({tag:el.tagName,testid:el.getAttribute("data-testid"),className:String(el.className),text:el.textContent?.slice(0,50),right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width,scroll:el.scrollWidth})).filter(x=>x.right>innerWidth+1).sort((a,b)=>b.right-a.right).slice(0,10));
    f.push(`${name}: page scrolls sideways by ${overflowX}px: ${JSON.stringify(outside)}`);
  }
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

// Each test has a fresh context, seeded settings and mocked call; allow independent
// cells to be scheduled together without reusing any first-view state.
test.describe.configure({ mode: "parallel" });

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

          // Issue 466: "Say this first", then the calm card after "I said it".
          test(`listening calm ${cell}`, async ({ page }) => {
            const id = `calm-${cell}`;
            if (KNOWN_FAILURES[id]) test.fail(true, KNOWN_FAILURES[id]);
            await routeChecks(page, sampleReply);
            await openScripted(page, { helper: SARAH_PHONE, reminder: true });
            const failures: string[] = [];
            const notes: string[] = [];
            await say(page, SAMPLE_LINES[0]);
            await expect(page.getByTestId("recording-reminder")).toBeVisible();
            await page.getByTestId("note").first().waitFor({ state: "attached" });
            for (const state of ["calm-reminder", "calm-said"]) {
              if (state === "calm-said") {
                await settledCallPress(page.getByRole("button", { name: messages(lang).listening.advice.saidIt }));
                await expect(page.getByTestId("tip-card")).toBeVisible();
                await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
                await expect(page.getByTestId("note-scroll")).toBeVisible();
              }
              await page.waitForTimeout(300);
              const m = await measureListening(page);
              notes.push(`${state} bar ${m.barFit} hidden ${Math.round(m.hidden)}`);
              failures.push(...listeningFailures(state, m, await midWordBreaksIntl(page)));
              await page.screenshot({ path: proofPath(`49b-fit/${state}-${cell}.png`) });
            }
            record("calm", failures, notes.join("; "));
            expect(failures, id).toEqual([]);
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
              notes.push(`${state} drops "${m.drops}" bar ${m.barFit} hidden ${Math.round(m.hidden)}${m.stopWord ? ` word ${m.stopWord.sw}/${m.stopWord.cw}` : ""}`);
              failures.push(...listeningFailures(state, m, await midWordBreaksIntl(page)));
              await page.screenshot({ path: proofPath(`49b-fit/${state}-${cell}.png`) });
            };
            await say(page, SAMPLE_LINES[0]);
            await page.getByTestId("note").first().waitFor({ state: "attached" });
            await say(page, SAMPLE_LINES[1]);
            await expect(page.getByTestId("status-careful")).toBeVisible();
            if (!(await page.getByTestId("status-careful").getByText(t.listening.advice.careful.title, { exact: true }).isVisible()))
              failures.push("careful: the Be careful title is not visible");
            await check("careful");
            for (const line of SAMPLE_LINES.slice(2)) await say(page, line);
            await expect(page.getByTestId("status-stop")).toBeVisible();
            await expect(page.getByTestId("stop-quote")).toBeVisible();
            await expect(page.locator(".v5-stop-word")).toHaveText(t.listening.v4.stop.word);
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
            const failures = listeningFailures("problem-d", m, await midWordBreaksIntl(page));
            await page.screenshot({ path: proofPath(`49b-fit/problem-d-${cell}.png`) });
            record("problem", failures, `drops "${m.drops}" bar ${m.barFit} hidden ${Math.round(m.hidden)}`);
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
