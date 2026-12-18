import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";

// Large-print ("sharp") Summary lane: before (origin/main) and after captures. Capture only, no
// assertions on the look. SHARP_SUMMARY_PHASE=before writes the "before" set (run from a checkout
// of origin/main with SHARP_SUMMARY_OUT pointing here); the default writes "after".
// Same calls as tests/58 (calm, Be careful, STOP), a fixed clock, no paid calls: the summary
// route is held open for the writing state and never answered.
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
  { ...base, id: "calm", title: 'Call from "Dr. Patel\'s office"', about: ["Appointment confirmed for Friday at 10 am."], verdict: "ok", reasons: [] },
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

const settle = (page: import("@playwright/test").Page) =>
  page.evaluate(() => document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));

for (const size of SIZES)
  for (const step of [0, 4] as const)
    for (const contrast of ["normal", "high"] as const) {
      const tag = `${size.id}-${step ? 200 : 100}${contrast === "high" ? "-hc" : ""}`;
      test(`sharp summary proof ${tag}`, async ({ page }) => {
        await page.setViewportSize({ width: size.w, height: size.h });
        await seedSettings(page, { textStep: step, contrast });
        await page.clock.install({ time: NOW });
        // Writing state: the summary request is held, so "Writing your summary…" stays up.
        await page.route("**/mycallhelper/api/summary", () => new Promise(() => {}));
        await page.goto(APP);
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
          await settle(page);
          await page.screenshot({ path: path.join(OUT, `summary-${id}-${tag}.png`), fullPage: true });
        }

        // The delete dialog, over the Be careful summary.
        await page.goto(`${APP}call?id=careful`);
        await waitForHydration(page);
        await page.getByTestId("delete-call").click();
        await expect(page.getByTestId("delete-keep")).toBeVisible();
        await settle(page);
        await page.screenshot({ path: path.join(OUT, `delete-dialog-${tag}.png`) });

        await page.goto(`${APP}call?id=writing&writing=1`);
        await waitForHydration(page);
        await expect(page.getByTestId("call-writing")).toBeVisible();
        await settle(page);
        await page.screenshot({ path: path.join(OUT, `writing-${tag}.png`) });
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
    await page.goto(APP);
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
      expect(parseFloat(m.fontSize), `${id}: title at most 40px below 400px`).toBeLessThanOrEqual(40);
      expect(m.overflow, `${id}: title inside its box`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(TITLE_OUT, `title-${id}-320x568-200${contrast === "high" ? "-hc" : ""}.png`) });
    }
  });
