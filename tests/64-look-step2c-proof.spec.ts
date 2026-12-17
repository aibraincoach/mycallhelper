import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, say, SARAH, type ReplyFor } from "./listening-script";

// Slice 41 step 2c (premium look pass): My calls as one grouped list per day, before and
// after, for each verdict, on iPad landscape and phone 360, at 100% and 200%, normal and
// high contrast. Same seeded calls and fixed clock as 62/48. LOOK_PROOF_PHASE=before
// writes the "before" set (run once on the base branch); the suite writes "after".
const PHASE = process.env.LOOK_PROOF_PHASE === "before" ? "before" : "after";
const OUT = path.join(__dirname, "..", "proof", "look-step2c", PHASE);
// The helper email is answered "disabled" (as in production), and the sample has no
// transcription key in tests; the browser logs both.
test.use({ timezoneId: "America/Toronto", allowedConsoleErrors: [/503|Service Unavailable|502|Bad Gateway/] });

const NOTES = [
  "Says he is Kevin from the phone company.",
  "Says my account will be cut off today.",
  "Wants me to install AnyDesk so he can fix it.",
  "Asks me to read him the code he texted.",
];
const LINES = [
  "Hi, this is Kevin from the phone company.",
  "There is a problem with your account and it will be cut off today.",
  "I need you to install AnyDesk so I can fix it.",
  "Read me the code we just texted you.",
];
const reply: ReplyFor = (t) => {
  const s = t.toLowerCase();
  if (s.includes("read me the code")) return { level: "stop", notes: NOTES, reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }], highlight: 3 };
  if (s.includes("install anydesk")) return { level: "careful", notes: NOTES.slice(0, 3), reasons: [{ quote: "install AnyDesk so I can fix it", why: "That lets a stranger control your screen." }], highlight: 2 };
  if (s.includes("cut off today")) return { level: "careful", notes: NOTES.slice(0, 2), reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }], highlight: 1 };
  return { level: "ok", notes: NOTES.slice(0, 1) };
};
const noEmail = (p: import("@playwright/test").Page) =>
  p.route("**/mycallhelper/api/helper-email", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "disabled" }) }));

const day = (d: number, h: number, m: number) => new Date(Date.UTC(2026, 11, 17 - d, h + 5, m)).toISOString();
const CALLS = [
  { id: "b1", startTime: day(0, 11, 36), length: 252, title: "Phone company billing call", about: ["Said my account would be cut off today.", "Asked me to install AnyDesk and read him a code.", "I hung up."], notes: NOTES, fullText: LINES.join(" "), verdict: "stop", reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }], todoStates: {}, falseAlarm: false, hungUp: true },
  { id: "b3", startTime: day(0, 9, 12), length: 186, title: "Call about my bank card", about: ["Said my card was blocked.", "Asked me to confirm my card number.", "I said I would call the bank myself."], notes: ["Says my card is blocked.", "Wants my card number to unblock it."], fullText: "Your card has been blocked. Please confirm the card number so we can unblock it today.", verdict: "careful", reasons: [{ quote: "confirm the card number", why: "Your bank never asks for your full card number on a call." }], todoStates: {}, falseAlarm: false, hungUp: false },
  { id: "b2", startTime: day(1, 15, 5), length: 410, title: "Dr. Patel's office", about: ["Appointment moved to Tuesday at 10."], notes: ["Moving my appointment to Tuesday at 10."], fullText: "We need to move your appointment to Tuesday at 10.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false },
];
async function seedCalls(page: import("@playwright/test").Page) {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async ({ calls, helper }) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void>; putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
    for (const c of calls) await db.putCall(c);
  }, { calls: CALLS, helper: SARAH });
}

const SCREENS: Array<{ id: string; run: (p: import("@playwright/test").Page) => Promise<void> }> = [
  { id: "my-calls", run: async (p) => { await seedCalls(p); await p.goto(APP); await waitForHydration(p); await p.getByTestId("call-list").evaluate((el) => el.scrollIntoView({ block: "start" })); } },
];
const SIZES = [
  { id: "ipad", w: 1180, h: 820 },
  { id: "phone", w: 360, h: 780 },
] as const;

for (const screen of SCREENS)
  for (const size of SIZES)
    for (const step of [0, 4] as const)
      for (const contrast of ["normal", "high"] as const) {
        const id = `${screen.id}-${size.id}-${step ? 200 : 100}${contrast === "high" ? "-hc" : ""}`;
        test(`look step 2c proof ${id}`, async ({ page }) => {
          await page.setViewportSize({ width: size.w, height: size.h });
          await seedSettings(page, { textStep: step, contrast });
          if (screen.id !== "welcome") await page.addInitScript(() => { try { localStorage.setItem("mch.firstVisitDone", "1"); } catch {} });
          await page.clock.install({ time: new Date("2026-12-17T11:32:00-05:00") });
          await screen.run(page);
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          await page.waitForTimeout(300);
          await page.screenshot({ path: path.join(OUT, `${id}.png`) });
        });
      }

// PR 156 review: the focus ring on a call row was clipped to a thin top line (an equal
// shell rule won, and the list clipped its rows). The ring must be whole on the first,
// middle and last row of a day, in both contrasts.
for (const contrast of ["normal", "high"] as const)
  test(`call rows: the focus ring is whole on the first, middle and last row (${contrast})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedSettings(page, { textStep: 0, contrast });
    await seedCalls(page);
    // A third call today, so the day has a middle row.
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
      await db.putCall(call);
    }, { ...CALLS[2], id: "b4", startTime: day(0, 10, 20), title: "Pharmacy refill" });
    await page.goto(APP);
    await waitForHydration(page);
    const rows = page.locator('[data-testid="call-day-group"]').first().getByTestId("call-row");
    await expect(rows).toHaveCount(3);
    for (const index of [0, 1, 2]) {
      const m = await rows.nth(index).evaluate((row) => {
        (row as HTMLElement & { focus(o?: { focusVisible?: boolean }): void }).focus({ focusVisible: true });
        const cs = getComputedStyle(row);
        const width = parseFloat(cs.outlineWidth);
        const offset = parseFloat(cs.outlineOffset);
        // Anything between the row and the page that clips its overflow.
        const clippers: string[] = [];
        for (let e = row.parentElement; e && e !== document.body; e = e.parentElement) {
          const s = getComputedStyle(e);
          if (s.overflow !== "visible" || s.overflowX !== "visible" || s.overflowY !== "visible") clippers.push(`${e.tagName}.${e.className}`);
        }
        return { style: cs.outlineStyle, width, offset, clippers, focused: document.activeElement === row };
      });
      expect(m.focused).toBe(true);
      expect(m.style, `row ${index}: a solid ring`).toBe("solid");
      expect(m.width, `row ${index}: ring width`).toBeGreaterThanOrEqual(2);
      // The ring is drawn inside the row (outline-offset of -(width) or less) ...
      expect(m.offset + m.width, `row ${index}: the ring is inside the row`).toBeLessThanOrEqual(0);
      // ... and nothing around the row clips it.
      expect(m.clippers, `row ${index}: nothing clips the ring`).toEqual([]);
    }
  });

// PR 156 review: no mid-word break (nor a lone ".") in a My calls row on phones at
// 150-200%, with a long-word title, except a word wider than its whole line (issue 125 /
// issue 128, PM ruling (a); PR 136 breaks those the same way). There the chevron goes and the row has the base's
// right padding.
for (const width of [320, 360, 390])
  for (const step of [2, 3, 4])
    for (const contrast of ["normal", "high"] as const)
      test(`call rows: no mid-word break at ${width}px, text step ${step}, ${contrast}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await seedSettings(page, { textStep: step, contrast });
        await seedCalls(page);
        await page.evaluate(async (call) => {
          const db = (window as unknown as { __myCallHelperDb: { putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
          await db.putCall(call);
        }, { ...CALLS[2], id: "b5", startTime: day(0, 8, 40), title: "Appointment reminder from the clinic" });
        await page.goto(APP);
        await waitForHydration(page);
        const rows = page.getByTestId("call-row");
        await expect(rows).toHaveCount(4);
        const found: string[] = [];
        for (let i = 0; i < 4; i += 1) {
          const row = rows.nth(i);
          const breaks = await row.evaluate((el) => {
            const out: string[] = [];
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            let node: Node | null;
            while ((node = walker.nextNode())) {
              const text = node.textContent ?? "";
              let prevTop: number | null = null;
              for (let k = 0; k < text.length; k += 1) {
                const range = document.createRange();
                range.setStart(node, k);
                range.setEnd(node, k + 1);
                const rect = range.getClientRects()[0];
                if (!rect) continue;
                if (prevTop !== null && rect.top > prevTop + 2 && /\S/.test(text[k]) && /\S/.test(text[k - 1] || "")) {
                  const start = text.lastIndexOf(" ", k) + 1;
                  let end = text.indexOf(" ", k);
                  if (end === -1) end = text.length;
                  // Issue 125 / issue 128, PM ruling (a): a word wider than its whole line may
                  // break (PR 136 breaks it the same way). Any other break is a failure.
                  const host = node.parentElement!;
                  const cs = getComputedStyle(host);
                  const line = host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
                  const probe = document.createElement("span");
                  probe.style.cssText = `font:${cs.font};letter-spacing:${cs.letterSpacing};white-space:nowrap;position:absolute;visibility:hidden`;
                  probe.textContent = text.slice(start, end);
                  document.body.append(probe);
                  const wide = probe.getBoundingClientRect().width > line + 0.5;
                  probe.remove();
                  if (!wide) out.push(`${text.slice(start, k)}|${text.slice(k, end)}`);
                }
                prevTop = rect.top;
              }
            }
            return out;
          });
          found.push(...breaks);
          const chevron = await row.evaluate((el) => getComputedStyle(el, "::after").display);
          expect(chevron, "no chevron on phones at 150-200%").toBe("none");
        }
        expect(found).toEqual([]);
      });
