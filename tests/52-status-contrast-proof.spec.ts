import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, SARAH, say } from "./listening-script";

// Slice 29 (#79, #92): the summary in each verdict and My calls, iPad landscape and phone,
// 100% and 200%, normal and high contrast. STATUS_PROOF_PHASE=before writes the "before" set.
const PHASE = process.env.STATUS_PROOF_PHASE === "before" ? "before" : "after";
const OUT = path.join(__dirname, "..", "proof", "status-contrast", PHASE);
test.use({ timezoneId: "America/Toronto", allowedConsoleErrors: [/503|Service Unavailable/] });

const day = (d: number, h: number, m: number) => new Date(Date.UTC(2026, 11, 17 - d, h + 5, m)).toISOString();
const base = { notes: ["Says he is Kevin from the phone company."], fullText: "Hi, this is Kevin.", todoStates: {}, falseAlarm: false };
const CALLS = [
  { ...base, id: "s-stop", startTime: day(0, 11, 36), length: 252, title: "Phone company billing call", about: ["Said my account would be cut off today."], verdict: "stop", reasons: [{ quote: "Read me the code we just texted you", why: "That code unlocks your account. Keep it private." }], hungUp: true },
  { ...base, id: "s-careful", startTime: day(0, 9, 10), length: 180, title: "Bank card call", about: ["Said my card was blocked."], verdict: "careful", reasons: [{ quote: "your card is blocked", why: "Banks don't call to say this. Call the number on your card." }], hungUp: false },
  { ...base, id: "s-ok", startTime: day(1, 15, 5), length: 410, title: "Dr. Patel's office", about: ["Appointment moved to Tuesday at 10."], verdict: "ok", reasons: [], hungUp: false, summaryFailed: false },
];
const noEmail = (p: import("@playwright/test").Page) =>
  p.route("**/api/helper-email", (r) => r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false, error: "disabled" }) }));

const SCREENS = [
  { id: "my-calls", url: MY_CALLS, ready: "my-calls-screen" },
  { id: "summary-ok", url: `${APP}call?id=s-ok`, ready: "verdict-card" },
  { id: "summary-careful", url: `${APP}call?id=s-careful`, ready: "verdict-card" },
  { id: "summary-stop", url: `${APP}call?id=s-stop`, ready: "verdict-card" },
];
const SIZES = [
  { id: "ipad", width: 1180, height: 820 },
  { id: "phone", width: 360, height: 780 },
];

test.describe("status contrast proof", () => {
  for (const s of SCREENS)
    for (const size of SIZES)
      for (const step of [0, 4])
        for (const contrast of ["normal", "high"] as const) {
          const name = `${s.id}-${size.id}-${step ? 200 : 100}${contrast === "high" ? "-hc" : ""}`;
          test(name, async ({ page }) => {
            await page.clock.install({ time: new Date(Date.UTC(2026, 11, 17, 17, 0)) });
            await page.setViewportSize({ width: size.width, height: size.height });
            await noEmail(page);
            await page.addInitScript(() => localStorage.setItem("mch.firstVisitDone", "1"));
            await seedSettings(page, { textStep: step, contrast });
            await page.goto(MY_CALLS);
            await waitForHydration(page);
            await page.evaluate(async ({ calls, helper }) => {
              const db = (window as unknown as { __myCallHelperDb: { setHelper(h: unknown): Promise<void>; putCall(c: unknown): Promise<void> } }).__myCallHelperDb;
              await db.setHelper(helper);
              for (const c of calls) await db.putCall(c);
            }, { calls: CALLS, helper: SARAH });
            await page.goto(s.url);
            await page.getByTestId(s.ready).waitFor();
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
          });
        }
});

// Review of a160efa: high-contrast side effects of the shared tokens, for the designer.
// --color-control-border (black) edges the top-bar controls and the Notes pills;
// --color-ok-tint makes the listening calm status card white.
test.describe("status contrast proof: token side effects (high contrast)", () => {
  for (const size of [
    { id: "phone-200", width: 360, height: 780, step: 4 },
    { id: "ipad-100", width: 1180, height: 820, step: 0 },
  ]) {
    test(`listening calm and top bar ${size.id}-hc`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await seedSettings(page, { textStep: size.step, contrast: "high" });
      await routeChecks(page, () => ({ level: "ok", notes: ["Says he is Kevin from the phone company."] }));
      await openScripted(page, { helper: SARAH, reminder: true });
      await say(page, "Hi, this is Kevin from the phone company.");
      await page.getByTestId("note").first().waitFor();
      // The calm card itself (the reminder takes its place until "I said it").
      await expect(page.getByTestId("tip-card")).toHaveCount(0);
      await page.getByRole("button", { name: "I said it" }).click();
      await page.getByTestId("tip-card").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(OUT, `listening-calm-${size.id}-hc.png`) });
      await page.getByTestId("top-bar").screenshot({ path: path.join(OUT, `top-bar-listening-${size.id}-hc.png`) });
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.getByTestId("top-bar").screenshot({ path: path.join(OUT, `top-bar-my-calls-${size.id}-hc.png`) });
    });
  }
});
