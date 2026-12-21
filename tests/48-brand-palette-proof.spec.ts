import path from "node:path";
import { test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, say, SARAH, type ReplyFor } from "./listening-script";

// Slice 28 (#60, Issue 90): before and after of the six main screens in the brand palette,
// on iPad landscape and phone, at 100% and 200%, normal and high contrast. The clock is
// fixed, so a re-run changes nothing unless the look changes. BRAND_PROOF_PHASE=before
// writes the "before" set (run once on main); the suite writes "after".
const PHASE = process.env.BRAND_PROOF_PHASE === "before" ? "before" : "after";
const OUT = path.join(__dirname, "..", "proof", "brand-palette", PHASE);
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
  p.route("**/api/helper-email", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "disabled" }) }));

const day = (d: number, h: number, m: number) => new Date(Date.UTC(2026, 11, 17 - d, h + 5, m)).toISOString();
const CALLS = [
  { id: "b1", startTime: day(0, 11, 36), length: 252, title: "Phone company billing call", about: ["Said my account would be cut off today.", "Asked me to install AnyDesk and read him a code.", "I hung up."], notes: NOTES, fullText: LINES.join(" "), verdict: "stop", reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }], todoStates: {}, falseAlarm: false, hungUp: true },
  { id: "b2", startTime: day(1, 15, 5), length: 410, title: "Dr. Patel's office", about: ["Appointment moved to Tuesday at 10."], notes: ["Moving my appointment to Tuesday at 10."], fullText: "We need to move your appointment to Tuesday at 10.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false },
];
async function seedCalls(page: import("@playwright/test").Page) {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async ({ calls, helper }) => {
    const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void>; putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
    await db.setHelper(helper);
    for (const c of calls) await db.putCall(c);
  }, { calls: CALLS, helper: SARAH });
}

/** As in 31-layout-proof-wave-a: the browser holds audio until a real press, so the sample's start screen shows. */
async function holdAudioUntilPress(page: import("@playwright/test").Page): Promise<void> {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    let pressed = false;
    window.addEventListener("click", (e) => {
      if (e.isTrusted) pressed = true;
    }, true);
    window.AudioContext = class extends Orig {
      constructor(options?: AudioContextOptions) {
        super(options);
        if (!pressed) void super.suspend();
      }
      get state(): AudioContextState {
        return pressed ? super.state : "suspended";
      }
      resume(): Promise<void> {
        return pressed ? super.resume() : new Promise(() => {});
      }
    } as typeof AudioContext;
  });
}

const SCREENS: Array<{ id: string; run: (p: import("@playwright/test").Page) => Promise<void> }> = [
  { id: "welcome", run: async (p) => { await p.goto(`${APP}welcome`); await waitForHydration(p); } },
  { id: "my-calls", run: async (p) => { await seedCalls(p); await p.goto(MY_CALLS); await waitForHydration(p); await p.getByText("Dr. Patel's office").first().waitFor(); } },
  { id: "listening-calm", run: async (p) => { await routeChecks(p, reply); await openScripted(p, { helper: SARAH }); await say(p, LINES[0]); await p.getByTestId("note").first().waitFor(); } },
  { id: "careful", run: async (p) => { await routeChecks(p, reply); await noEmail(p); await openScripted(p, { helper: SARAH }); await p.getByText("I said it").click(); for (const l of LINES.slice(0, 2)) await say(p, l); await p.getByTestId("status-careful").waitFor(); } },
  { id: "stop", run: async (p) => { await routeChecks(p, reply); await noEmail(p); await openScripted(p, { helper: SARAH }); for (const l of LINES) await say(p, l); await p.getByTestId("status-stop").waitFor(); } },
  // The page the brand sample board draws (design/sample-start/PadLSampleBrand).
  { id: "sample-call", run: async (p) => { await holdAudioUntilPress(p); await p.goto(`${APP}demo`); await waitForHydration(p); await p.getByTestId("demo-start-button").waitFor(); } },
  { id: "summary", run: async (p) => { await seedCalls(p); await p.goto(`${APP}call?id=b1`); await waitForHydration(p); await p.getByTestId("call-summary").waitFor(); } },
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
        test(`brand proof ${id}`, async ({ page }) => {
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
