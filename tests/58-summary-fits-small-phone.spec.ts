import fs from "node:fs";
import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

// Slice 34 (issues 128 and 125): nobody scrolls sideways on the call summary, and a long title
// wraps inside the screen. Every verdict, a failed summary, a 60-character title and a title that
// is one 30-character word; 320, 360 and 390 px wide; 100% to 200%; both contrasts; with a helper
// (the Email button only shows then, so it is the wider case).
const OUT = path.join(__dirname, "..", "proof", "summary-fits", "after");
const base = {
  startTime: "2026-12-16T15:00:00.000Z",
  length: 420,
  notes: [],
  fullText: "Caller: hello.",
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
};
const careful = {
  about: ["Said the account would be cut off today.", "Offered a credit."],
  verdict: "careful",
  reasons: [{ quote: "cut off today", why: "Real companies don't rush you like this." }],
};
export const SUMMARY_CALLS = [
  { ...base, id: "fit-ok", title: 'Call from "Dr. Patel\'s office"', about: ["Appointment confirmed for Friday at 10 am."], verdict: "ok", reasons: [] },
  { ...base, ...careful, id: "fit-careful", title: 'Call from "the phone company"' },
  {
    ...base,
    id: "fit-stop",
    title: 'Call from "Canada Revenue Agency"',
    about: ["Officer Brooks said you owed back taxes.", "He asked for Apple gift card numbers."],
    verdict: "stop",
    reasons: [{ quote: "gift cards", why: "Government agencies do not take payment in gift cards." }],
  },
  { ...base, id: "fit-failed", title: "", about: [], verdict: "stop", reasons: [], summaryFailed: true },
  { ...base, ...careful, id: "fit-title60", title: 'Call from "Northern Ontario Regional Utilities billing office"' },
  { ...base, ...careful, id: "fit-word30", title: "Supercalifragilisticexpialidoc" },
];

for (const width of [320, 360, 390])
  for (const step of [0, 1, 2, 3, 4])
    for (const contrast of ["normal", "high"] as const) {
      const pct = [100, 125, 150, 175, 200][step];
      test(`summary ${width}px ${pct}% ${contrast}: no sideways scroll, nothing past the edge`, async ({ page }) => {
        await page.setViewportSize({ width, height: 780 });
        await seedSettings(page, { textStep: step, contrast });
        await page.goto(MY_CALLS);
        await waitForHydration(page);
        await page.evaluate(async (calls) => {
          const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
          await db.setHelper({ name: "Sarah", email: "sarah@example.com", phone: "416-555-0123" });
          for (const c of calls) await db.putCall(c);
        }, SUMMARY_CALLS);
        for (const call of SUMMARY_CALLS) {
          await page.goto(`${APP}call?id=${call.id}`);
          await waitForHydration(page);
          await expect(page.getByTestId("verdict-card")).toBeVisible();
          await page.evaluate(() => document.fonts.ready);
          const m = await page.evaluate((vw) => {
            const over: string[] = [];
            // Issue 282: the one chip row never wraps; on the narrowest/zoomed phones it scrolls
            // inside itself. Its own box must still fit, and the page never scrolls sideways.
            const inChipRow = (el: Element | null) => !!el?.closest('[data-testid="call-chips"]');
            for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
              const r = el.getBoundingClientRect();
              if (inChipRow(el)) continue;
              if (r.width > 0 && r.right > vw + 0.5) over.push(`${el.tagName} "${el.innerText?.slice(0, 30)}"`);
            }
            const chips = document.querySelector('[data-testid="call-chips"]')?.getBoundingClientRect();
            if (chips && chips.right > vw + 0.5) over.push(`chip row right ${chips.right}`);
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              if (!n.textContent?.trim()) continue;
              if (inChipRow(n.parentElement)) continue;
              const range = document.createRange();
              range.selectNodeContents(n);
              const right = Math.max(0, ...Array.from(range.getClientRects()).map((r) => r.right));
              if (right > vw + 0.5) over.push(`text "${n.textContent.trim().slice(0, 30)}"`);
            }
            return { sideScroll: document.documentElement.scrollWidth - vw, over };
          }, width);
          expect.soft(m.sideScroll, `${call.id}: no sideways scroll`).toBeLessThanOrEqual(0);
          expect.soft(m.over, `${call.id}: nothing past the right edge`).toEqual([]);
          // F5: the proof captures at 320 and 360 px, 200%.
          if (step === 4 && contrast === "normal" && width !== 390) {
            fs.mkdirSync(OUT, { recursive: true });
            await page.screenshot({ path: path.join(OUT, `${call.id}-${width}-200.png`), fullPage: true });
          }
        }
      });
    }
