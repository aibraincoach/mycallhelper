// Slice 249: capture the saved call screen (/call?id=...) for the designer.
// Capture only — no product code touched. 200% = the app's own textStep 4
// (same method as tests/58-summary-fits-small-phone.spec.ts), seeded via
// addInitScript like tests/helpers.seedSettings. Run keyless via testslot.
import { chromium } from "@playwright/test";

const BASE = process.env.MCH_BASE ?? "http://127.0.0.1:3261";
// Slice 249 step 2: MCH_OUT=.../after writes the after-fix set; default is the before set.
const OUT = process.env.MCH_OUT ?? `${process.cwd()}/measure/results/249`;

const CALL = {
  id: "249-saved-call",
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 312,
  title: "Call from the bank",
  about: ["A question about a card"],
  notes: [],
  fullText:
    "Caller: This is your bank calling about unusual activity on your card. " +
    "Me: Which card? Caller: The one ending in 4419, we need you to confirm the full number.",
  verdict: "stop",
  reasons: [
    { quote: "confirm the full number", why: "Banks don't ask for your full card number on a call." },
    { quote: "unusual activity", why: "Pressure about unusual activity is a common scam setup." },
  ],
  todoStates: {
    "Call your bank back on the number on your card": false,
    "Write down the number they called from": true,
    "Do not share one-time passcodes with the caller": false,
    "Tell a family member what the caller asked for": false,
  },
  falseAlarm: false,
  hungUp: true,
};

const SHOTS = [
  { name: "call-saved-ipad-100.png", w: 820, h: 1180, textStep: 0 },
  { name: "call-saved-ipad-200.png", w: 820, h: 1180, textStep: 4 },
  { name: "call-saved-phone-100.png", w: 360, h: 780, textStep: 0 },
  { name: "call-saved-phone-200.png", w: 360, h: 780, textStep: 4 },
];

const browser = await chromium.launch();
try {
  for (const s of SHOTS) {
    const page = await browser.newPage({ viewport: { width: s.w, height: s.h } });
    await page.addInitScript((step) => {
      try {
        window.localStorage.setItem("mch.settings", JSON.stringify({ textStep: step, contrast: "normal" }));
      } catch { /* about:blank */ }
    }, s.textStep);
    await page.goto(`${BASE}/mycallhelper/`, { waitUntil: "domcontentloaded" });
    await page.locator('[data-testid="top-bar-title"], [data-testid="top-bar-my-calls"]').first().waitFor({ timeout: 15000 });
    await page.waitForFunction(() => typeof window.__myCallHelperDb !== "undefined", null, { timeout: 15000 });
    await page.evaluate(async (record) => {
      const db = window.__myCallHelperDb;
      await db.putCall(record);
    }, CALL);
    await page.goto(`${BASE}/mycallhelper/call?id=${CALL.id}`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("call-summary").waitFor({ timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${s.name}`, fullPage: true });
    console.log("saved", s.name);
    await page.close();
  }
} finally {
  await browser.close();
}
