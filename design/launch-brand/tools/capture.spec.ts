import fs from "node:fs";
import { test } from "../../../tests/fixtures";
import { APP, seedSettings, waitForHydration } from "../../../tests/helpers";
import { openScripted, routeChecks, say, SARAH, type ReplyFor } from "../../../tests/listening-script";

const OUT = "/home/user/gallery/src";
fs.mkdirSync(OUT, { recursive: true });
const CSS = fs.readFileSync("/tmp/brand-app.css", "utf8");
test.use({ deviceScaleFactor: 2, timezoneId: "America/Toronto" });

const NOTES = [
  "Says he is Kevin from the phone company's billing team.",
  "Says my account will be cut off today.",
  "Offers a $50 credit because I'm a loyal customer.",
  "Wants me to install AnyDesk so he can fix it.",
  "Asks me to read him the code he texted.",
];
const LINES = [
  "Hi, this is Kevin from the phone company's billing team.",
  "There is a problem with your account and it will be cut off today.",
  "As a loyal customer you get a fifty dollar credit.",
  "I need you to install AnyDesk so I can fix it.",
  "Read me the code we just texted you.",
];
const CALM_NOTES = ["Says he is Dr. Patel's office.", "Moving my appointment to Tuesday at 10.", "Bring my pill bottles and my health card.", "Wants me to call back if Tuesday doesn't work."];
const CALM_LINES = ["Hi, this is Dr. Patel's office calling.", "We need to move your appointment to Tuesday at 10.", "Please bring your pill bottles and your health card.", "Call us back if Tuesday doesn't work for you."];

const scamReply: ReplyFor = (t: string) => {
  const s = t.toLowerCase();
  if (s.includes("read me the code")) return { level: "stop", notes: NOTES, reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }], highlight: 4 };
  if (s.includes("install anydesk")) return { level: "careful", notes: NOTES.slice(0, 4), reasons: [{ quote: "install AnyDesk so I can fix it", why: "That lets a stranger control your screen." }], highlight: 3 };
  if (s.includes("fifty dollar")) return { level: "careful", notes: NOTES.slice(0, 3), reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }], highlight: 1 };
  if (s.includes("cut off today")) return { level: "careful", notes: NOTES.slice(0, 2), reasons: [{ quote: "it will be cut off today", why: "Real companies don't rush you like this." }], highlight: 1 };
  return { level: "ok", notes: NOTES.slice(0, 1) };
};
const calmReply: ReplyFor = (t: string) => {
  const n = CALM_LINES.filter((l) => t.includes(l.slice(0, 20))).length || 1;
  return { level: "ok", notes: CALM_NOTES.slice(0, n) };
};

async function brand(page: import("@playwright/test").Page) {
  await page.addStyleTag({ content: CSS });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(400);
}
async function visited(page: import("@playwright/test").Page) {
  await page.addInitScript(() => { try { localStorage.setItem("mch.firstVisitDone", "1"); } catch {} });
}

const SHOTS: Array<{ id: string; w: number; h: number; step: number; contrast: "normal" | "high"; run: (p: import("@playwright/test").Page) => Promise<void> }> = [
  { id: "stop-ipad", w: 1180, h: 820, step: 0, contrast: "normal", run: async (p) => { await routeChecks(p, scamReply); await p.route('**/mycallhelper/api/helper-email', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'disabled' }) })); await openScripted(p, { helper: null }); for (const l of LINES.slice(0, 4)) await say(p, l); await p.clock.fastForward("04:00"); await say(p, LINES[4]); await p.clock.fastForward("00:12"); await p.getByTestId("status-stop").waitFor(); } },
  { id: "careful-ipad", w: 1180, h: 820, step: 0, contrast: "normal", run: async (p) => { await routeChecks(p, scamReply); await p.route('**/mycallhelper/api/helper-email', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'disabled' }) })); await openScripted(p, { helper: SARAH }); await p.getByText("I said it").click(); for (const l of LINES.slice(0, 2)) await say(p, l); await p.clock.fastForward("01:48"); await p.getByTestId("status-careful").waitFor(); } },
  { id: "calm-ipad", w: 1180, h: 820, step: 0, contrast: "normal", run: async (p) => { await routeChecks(p, calmReply); await openScripted(p, { helper: SARAH }); await p.getByText("I said it").click(); for (const l of CALM_LINES) await say(p, l); await p.clock.fastForward("02:35"); await p.getByTestId("status-ok").waitFor(); } },
  { id: "stop-phone-200", w: 360, h: 780, step: 4, contrast: "normal", run: async (p) => { await routeChecks(p, scamReply); await p.route('**/mycallhelper/api/helper-email', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'disabled' }) })); await openScripted(p, { helper: null }); for (const l of LINES.slice(0, 4)) await say(p, l); await p.clock.fastForward("04:00"); await say(p, LINES[4]); await p.clock.fastForward("00:12"); await p.getByTestId("status-stop").waitFor(); } },
  { id: "stop-ipad-200-hc", w: 1180, h: 820, step: 4, contrast: "high", run: async (p) => { await routeChecks(p, scamReply); await p.route('**/mycallhelper/api/helper-email', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'disabled' }) })); await openScripted(p, { helper: null }); for (const l of LINES.slice(0, 4)) await say(p, l); await p.clock.fastForward("04:00"); await say(p, LINES[4]); await p.clock.fastForward("00:12"); await p.getByTestId("status-stop").waitFor(); } },
  { id: "welcome-ipad", w: 1180, h: 820, step: 0, contrast: "normal", run: async (p) => { await p.goto(`${APP}welcome`); await waitForHydration(p); } },
];

for (const s of SHOTS)
  test(`gallery ${s.id}`, async ({ page }) => {
    await page.setViewportSize({ width: s.w, height: s.h });
    await seedSettings(page, { textStep: s.step, contrast: s.contrast });
    if (s.id !== "welcome-ipad") await visited(page);
    await page.clock.install({ time: new Date("2026-12-17T11:32:00-05:00") });
    await s.run(page);
    await brand(page);
    await page.screenshot({ path: `${OUT}/${s.id}.png` });
  });

const day = (d: number, h: number, m: number) => new Date(Date.UTC(2026, 11, 17 - d, h + 5, m)).toISOString();
const CALLS = [
  { id: "g1", startTime: day(0, 11, 36), length: 252, title: "Phone company billing call", about: ["Said my account would be cut off today.", "Asked me to install AnyDesk and read him a code.", "I hung up."], notes: NOTES, fullText: LINES.join(" "), verdict: "stop", reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }], todoStates: {}, falseAlarm: false, hungUp: true },
  { id: "g2", startTime: day(1, 15, 5), length: 410, title: "Dr. Patel's office", about: ["Appointment moved to Tuesday at 10.", "Bring pill bottles and the health card."], notes: CALM_NOTES, fullText: CALM_LINES.join(" "), verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false },
  { id: "g3", startTime: day(3, 10, 20), length: 185, title: "Pharmacy refill", about: ["Blood pressure pills are ready.", "Pick up after 2 PM."], notes: ["Says my blood pressure pills are ready.", "Can pick up after 2 PM."], fullText: "Your blood pressure pills are ready.", verdict: "ok", reasons: [], todoStates: {}, falseAlarm: false, hungUp: false },
];
async function seedCalls(page: import("@playwright/test").Page) {
  await page.goto(APP); await waitForHydration(page);
  await page.evaluate(async ({ calls, helper }) => { const db = (window as any).__myCallHelperDb; await db.clearHelper(); for (const c of calls) await db.putCall(c); }, { calls: CALLS, helper: SARAH });
}
test("gallery my-calls", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 }); await visited(page); await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.clock.install({ time: new Date("2026-12-17T12:10:00-05:00") }); await seedCalls(page); await page.goto(APP); await waitForHydration(page); await page.getByText("Dr. Patel's office").first().waitFor();
  await brand(page); await page.screenshot({ path: `${OUT}/my-calls.png` });
  await page.getByTestId("call-search-input").fill("doctor"); await page.waitForTimeout(400); await brand(page); await page.screenshot({ path: `${OUT}/my-calls-search.png` });
});
test("gallery summary", async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 }); await visited(page); await seedSettings(page, { textStep: 0, contrast: "normal" });
  await page.clock.install({ time: new Date("2026-12-17T12:10:00-05:00") }); await seedCalls(page); await page.goto(`${APP}call?id=g1`); await waitForHydration(p(page)); await page.getByTestId("call-summary").waitFor();
  await brand(page); await page.screenshot({ path: `${OUT}/summary.png` });
});
function p(x: any) { return x; }
