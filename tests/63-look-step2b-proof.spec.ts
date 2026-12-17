import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, say, SARAH, type ReplyFor } from "./listening-script";

// Slice 41 step 2b (premium look pass): the summary's verdict card and tabs, before and
// after, for each verdict, on iPad landscape and phone 360, at 100% and 200%, normal and
// high contrast. Same seeded calls and fixed clock as 62/48. LOOK_PROOF_PHASE=before
// writes the "before" set (run once on the base branch); the suite writes "after".
const PHASE = process.env.LOOK_PROOF_PHASE === "before" ? "before" : "after";
const OUT = path.join(__dirname, "..", "proof", "look-step2b", PHASE);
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
  { id: "summary-ok", run: async (p) => { await seedCalls(p); await p.goto(`${APP}call?id=b2`); await waitForHydration(p); await p.getByTestId("call-summary").waitFor(); await p.getByTestId("verdict-card").evaluate((el) => el.scrollIntoView({ block: "start" })); } },
  { id: "summary-careful", run: async (p) => { await seedCalls(p); await p.goto(`${APP}call?id=b3`); await waitForHydration(p); await p.getByTestId("call-summary").waitFor(); await p.getByTestId("verdict-card").evaluate((el) => el.scrollIntoView({ block: "start" })); } },
  { id: "summary-stop", run: async (p) => { await seedCalls(p); await p.goto(`${APP}call?id=b1`); await waitForHydration(p); await p.getByTestId("call-summary").waitFor(); await p.getByTestId("verdict-card").evaluate((el) => el.scrollIntoView({ block: "start" })); } },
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
        test(`look step 2b proof ${id}`, async ({ page }) => {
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

// PR 155 review: the verdict card never breaks a word (nor leaves its final "." alone on a
// line) on phones at any text size. At 175-200% on phones (and 150% under 360px) the icon sits
// above the heading.
for (const width of [320, 360, 390])
  for (const step of [0, 1, 2, 3, 4])
    for (const contrast of ["normal", "high"] as const)
      test(`verdict card: no mid-word break at ${width}px, text step ${step}, ${contrast}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 780 });
        await seedSettings(page, { textStep: step, contrast });
        await seedCalls(page);
        const found: string[] = [];
        for (const id of ["b1", "b2", "b3"]) {
          await page.goto(`${APP}call?id=${id}`);
          await waitForHydration(page);
          await page.getByTestId("verdict-card").waitFor();
          const breaks = await page.getByTestId("verdict-card").evaluate((card) => {
            const out: string[] = [];
            const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
            let node: Node | null;
            while ((node = walker.nextNode())) {
              const text = node.textContent ?? "";
              let prevTop: number | null = null;
              for (let i = 0; i < text.length; i += 1) {
                const range = document.createRange();
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                const rect = range.getClientRects()[0];
                if (!rect) continue;
                if (prevTop !== null && rect.top > prevTop + 2 && /\S/.test(text[i]) && /\S/.test(text[i - 1] || "")) {
                  const start = text.lastIndexOf(" ", i) + 1;
                  let end = text.indexOf(" ", i);
                  if (end === -1) end = text.length;
                  out.push(`${text.slice(start, i)}|${text.slice(i, end)}`);
                }
                prevTop = rect.top;
              }
            }
            return out;
          });
          const iconAbove = await page.getByTestId("verdict-card").evaluate((card) => getComputedStyle(card).flexDirection === "column");
          // Phones at 175-200% (and 150% under 360px): icon above; beside everywhere else.
          expect(iconAbove, "icon above the heading only where beside would break a word").toBe(step >= 3 || (step === 2 && width < 360));
          found.push(...breaks.map((b) => `${id}: ${b}`));
        }
        expect(found).toEqual([]);
      });
