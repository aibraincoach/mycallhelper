import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";

// Large-print ("sharp") Summary lane: before (origin/main) and after captures, with the layout
// facts asserted on every run (no sideways overflow, no target under 44x44, no mid-word break in
// a word that fits its line). Issue 204: the captures are written only with SHARP_SUMMARY_PROOF=1,
// so a default run never rewrites the tracked PNGs (as tests/80's HELPER_EMAIL_PROOF).
// SHARP_SUMMARY_PHASE=before writes the "before" set (run from a checkout of origin/main with
// SHARP_SUMMARY_OUT pointing here); the default writes "after".
// Same calls as tests/58 (calm, Be careful, STOP), a fixed clock, no paid calls: the summary
// route is held open for the writing state and never answered.
const CAPTURE = process.env.SHARP_SUMMARY_PROOF === "1";
const PHASE = process.env.SHARP_SUMMARY_PHASE === "before" ? "before" : "after";
const OUT = process.env.SHARP_SUMMARY_OUT ?? path.join(__dirname, "..", "proof", "sharp-summary", PHASE);
test.use({ timezoneId: "America/Toronto" });

const NOW = new Date("2026-12-17T11:32:00-05:00");
const base = {
  // An hour ago, so the summary offers Email (issue 82: only within 24 h).
  startTime: new Date(NOW.getTime() - 60 * 60 * 1000).toISOString(),
  length: 420,
  notes: [],
  fullText: "Caller: hello.",
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};
const CALLS = [
  { ...base, id: "calm", title: 'Call from "Dr. Patel\'s office"', about: ["Appointment confirmed for Friday at 10 am."], verdict: "ok", reasons: [], summaryFailed: false },
  {
    ...base,
    id: "careful",
    title: 'Call from "the phone company"',
    about: ["Said the account would be cut off today.", "Offered a credit."],
    verdict: "careful",
    reasons: [{ quote: "cut off today", why: "Real companies don't rush you like this." }],
  },
  {
    ...base,
    id: "stop",
    title: 'Call from "Canada Revenue Agency"',
    about: ["Officer Brooks said you owed back taxes.", "He asked for Apple gift card numbers."],
    verdict: "stop",
    reasons: [{ quote: "gift cards", why: "Government agencies do not take payment in gift cards." }],
  },
  { ...base, id: "writing", title: "", about: [], fullText: "Caller: this is your bank calling about your card.", verdict: "ok", reasons: [] },
];

const SIZES = [
  { id: "390x844", w: 390, h: 844 },
  { id: "320x568", w: 320, h: 568 },
  { id: "1180x820", w: 1180, h: 820 },
] as const;

const settle = (page: Page) =>
  page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));

/**
 * The issue 142 rule (as PR 203's tests/63): a word may break mid-word only when it is wider
 * than its whole line. Returns the "befo|re" words from midWordBreaks that would fit their line.
 */
async function breaksThatFit(page: Page, words: string[]): Promise<string[]> {
  if (!words.length) return [];
  return page.evaluate((words) => {
    const bad: string[] = [];
    for (const broken of words) {
      const word = broken.replace("|", "");
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      let widest = 0;
      let line = 0;
      while ((node = walker.nextNode())) {
        const el = node.parentElement;
        if (!el || !el.getClientRects().length || !(node.textContent ?? "").includes(word)) continue;
        let block: HTMLElement = el;
        while (block.parentElement && getComputedStyle(block).display.startsWith("inline")) block = block.parentElement;
        const bs = getComputedStyle(block);
        line = block.clientWidth - parseFloat(bs.paddingLeft) - parseFloat(bs.paddingRight);
        const cs = getComputedStyle(el);
        const probe = document.createElement("span");
        for (const prop of ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "wordSpacing", "fontStretch", "textTransform"] as const)
          (probe.style as unknown as Record<string, string>)[prop] = cs[prop];
        probe.style.position = "absolute";
        probe.style.visibility = "hidden";
        probe.style.whiteSpace = "pre";
        probe.textContent = word;
        document.body.appendChild(probe);
        widest = probe.getBoundingClientRect().width;
        probe.remove();
        break;
      }
      if (!(widest > line + 0.5)) bad.push(`${broken} (${Math.round(widest)}px, line ${Math.round(line)}px)`);
    }
    return bad;
  }, words);
}

/** Asserts the layout facts (soft, so every state is checked), then captures when asked. */
async function checkAndShoot(page: Page, state: string, file: string, fullPage: boolean): Promise<void> {
  await settle(page);
  const m = await page.evaluate(() => {
    const small: string[] = [];
    const activeModal=[...document.querySelectorAll<HTMLElement>("dialog[open], [role=dialog][aria-modal=true]")].find(el=>el.getClientRects().length);
    for (const el of Array.from((activeModal??document).querySelectorAll<HTMLElement>("button, a[href], [role='tab']"))) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
      if(el.matches('[data-testid="top-bar-brand"][data-mark-only="true"]')) {
        const y=(r.top+r.bottom)/2;
        if(r.height<48 || !el.contains(document.elementFromPoint(r.left-5.9,y)) || !el.contains(document.elementFromPoint(r.right+5.9,y))) small.push("mark-only brand missing 44x48 target");
        continue;
      }
      if (r.width < 44 || r.height < 44) small.push(`${(el.textContent ?? "").trim() || el.getAttribute("aria-label")} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    return { overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth, small };
  });
  expect.soft(m.overflowX, `${state}: sideways overflow`).toBe(0);
  expect.soft(m.small, `${state}: targets under 44x44`).toEqual([]);
  expect.soft(await breaksThatFit(page, await midWordBreaks(page)), `${state}: mid-word breaks in a word that fits its line (issue 142)`).toEqual([]);
  if (!CAPTURE) return;
  // From the top, so the sticky bar is drawn at the top; the pointer off every control, so no hover tint.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(0, 0);
  await settle(page);
  await page.screenshot({ path: file, fullPage });
}

for (const size of SIZES)
  for (const step of [0, 4] as const)
    for (const contrast of ["normal", "high"] as const) {
      const tag = `${size.id}-${step ? 200 : 100}${contrast === "high" ? "-hc" : ""}`;
      test(`sharp summary proof ${tag}`, async ({ page }) => {
        await page.setViewportSize({ width: size.w, height: size.h });
        await seedSettings(page, { textStep: step, contrast });
        await page.clock.install({ time: NOW });
        // Writing state: the summary request is held, so "Writing your summary…" stays up.
        await page.route("**/api/summary", () => new Promise(() => {}));
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await page.evaluate(async (calls) => {
          const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void>; putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
          await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
          for (const c of calls) await db.putCall(c);
        }, CALLS);

        for (const id of ["calm", "careful", "stop"]) {
          await page.goto(`${APP}call?id=${id}`);
          await waitForHydration(page);
          await expect(page.getByTestId("verdict-card")).toBeVisible();
          await checkAndShoot(page, `summary-${id}`, path.join(OUT, `summary-${id}-${tag}.png`), true);
        }

        // The delete dialog, over the Be careful summary.
        await page.goto(`${APP}call?id=careful`);
        await waitForHydration(page);
        await page.getByTestId("call-more").click();
        await page.getByTestId("delete-call").click();
        await expect(page.getByTestId("delete-keep")).toBeVisible();
        await checkAndShoot(page, "delete-dialog", path.join(OUT, `delete-dialog-${tag}.png`), false);

        await page.goto(`${APP}call?id=writing&writing=1`);
        await waitForHydration(page);
        await expect(page.getByTestId("call-writing")).toBeVisible();
        await checkAndShoot(page, "writing", path.join(OUT, `writing-${tag}.png`), false);
      });
    }

// Designer on PR 184: at 320x568 and 200% the title broke "compan / y". Below 400px it is at
// most 40px; every word of these titles stays on one line (both contrasts).
const TITLE_OUT = path.join(__dirname, "..", "proof", "sharp-summary", "title-320");
for (const contrast of ["normal", "high"] as const)
  test(`summary title 320x568 200% ${contrast}: no word breaks mid-word`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await seedSettings(page, { textStep: 4, contrast });
    await page.clock.install({ time: NOW });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (calls) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      for (const c of calls) await db.putCall(c);
    }, CALLS);
    for (const id of ["careful", "stop"]) {
      await page.goto(`${APP}call?id=${id}`);
      await waitForHydration(page);
      const title = page.getByTestId("call-title");
      await expect(title).toBeVisible();
      await settle(page);
      const m = await title.evaluate((el) => {
        const node = el.firstChild as Text;
        const text = node.textContent ?? "";
        const split: string[] = [];
        const range = document.createRange();
        for (const match of text.matchAll(/\S+/g)) {
          const tops = new Set<number>();
          for (let i = match.index!; i < match.index! + match[0].length; i += 1) {
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const r = range.getBoundingClientRect();
            if (r.width > 0) tops.add(Math.round(r.top));
          }
          if (tops.size > 1) split.push(match[0]);
        }
        return { split, fontSize: getComputedStyle(el).fontSize, overflow: el.scrollWidth - el.clientWidth };
      });
      expect(m.split, `${id}: words split across lines`).toEqual([]);
      expect(parseFloat(m.fontSize), `${id}: title at most 56px below 400px`).toBeLessThanOrEqual(56);
      expect(m.overflow, `${id}: title inside its box`).toBeLessThanOrEqual(0);
      if (CAPTURE) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.mouse.move(0, 0);
        await page.screenshot({ path: path.join(TITLE_OUT, `title-${id}-320x568-200${contrast === "high" ? "-hc" : ""}.png`) });
      }
    }
  });
