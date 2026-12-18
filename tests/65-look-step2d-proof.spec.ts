import path from "node:path";
import { test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, say, SARAH, type ReplyFor } from "./listening-script";

// Slice 41 step 2d (premium look pass): the listening screen's status cards and Notes
// tabs (calm with the "Say this" reminder, calm, Be careful, STOP), before and after, on
// iPad landscape and phone 360, at 100% and 200%, normal and high contrast. Same script
// as 62. LOOK_PROOF_PHASE=before writes the "before" set; the suite writes "after".
const PHASE = process.env.LOOK_PROOF_PHASE === "before" ? "before" : "after";
const OUT = path.join(__dirname, "..", "proof", "look-step2d", PHASE);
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
  { id: "listening-reminder", run: async (p) => { await routeChecks(p, reply); await openScripted(p, { helper: SARAH }); await say(p, LINES[0]); await p.getByTestId("note").first().waitFor(); } },
  { id: "listening-calm", run: async (p) => { await routeChecks(p, reply); await openScripted(p, { helper: SARAH }); await say(p, LINES[0]); await p.getByTestId("note").first().waitFor(); const said = p.getByRole("button", { name: "I said it" }); if (await said.isVisible()) await said.click(); await p.getByTestId("status-ok").waitFor(); } },
  { id: "listening-careful", run: async (p) => { await routeChecks(p, reply); await openScripted(p, { helper: SARAH }); await say(p, LINES[0]); await say(p, LINES[1]); await say(p, LINES[2]); await p.getByTestId("status-careful").waitFor(); await p.waitForTimeout(300); } },
  { id: "listening-stop", run: async (p) => { await routeChecks(p, reply); await openScripted(p, { helper: SARAH }); for (const l of LINES) await say(p, l); await p.getByTestId("advice-stop").or(p.getByText("STOP", { exact: false }).first()).first().waitFor(); await p.waitForTimeout(300); } },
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
        test(`look step 2d proof ${id}`, async ({ page }) => {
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
