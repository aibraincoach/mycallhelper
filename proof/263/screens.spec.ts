import path from "node:path";
import { expect, test } from "../../tests/fixtures";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, type ReplyFor } from "../../tests/listening-script";

// Issue 263: real captures of the Listening and STOP screens used on the front page.
// Run: npx playwright test -c proof/263/screens.config.ts
const OUT = path.resolve(__dirname, "..", "..", "public", "brand");

test.use({ allowedConsoleErrors: [/502|Bad Gateway|500|Internal Server Error/] });

const CALM_TURNS: Array<{ spoken: string; note: string; stepMs: number }> = [
  {
    spoken: "Hi, this is Maria calling from Dr. Patel's office about your Thursday visit.",
    note: "Dr. Patel's office calling about Thursday's visit.",
    stepMs: 6_000,
  },
  {
    spoken: "We moved your appointment to 2:30 PM at the Elm Street clinic.",
    note: "Appointment moved to 2:30 PM at the Elm Street clinic.",
    stepMs: 11_000,
  },
  {
    spoken: "Please bring your current medicine list and your insurance card.",
    note: "Bring your current medicine list and insurance card.",
    stepMs: 13_000,
  },
  {
    spoken: "You do not need to fast before the blood test.",
    note: "No fasting needed before the blood test.",
    stepMs: 12_000,
  },
  {
    spoken: "Parking is free behind the building on Maple Avenue.",
    note: "Parking is free behind the building on Maple Ave.",
    stepMs: 14_000,
  },
  {
    spoken: "If you need to reschedule, just call us at 555-0148.",
    note: "Call 555-0148 if you need to reschedule.",
    stepMs: 12_000,
  },
];

const calmReply: ReplyFor = (text) => {
  const notes = CALM_TURNS.filter((t) => text.includes(t.spoken)).map((t) => t.note);
  return { level: "ok", notes: notes.length ? notes : [CALM_TURNS[0].note] };
};

test("capture real Listening screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.install({ time: new Date("2026-12-20T17:30:00.000Z") });
  await routeChecks(page, calmReply);
  await openScripted(page, { helper: SARAH });
  const said = page.getByRole("button", { name: "I said it" });
  if (await said.isVisible()) await said.click();
  for (let i = 0; i < CALM_TURNS.length; i += 1) {
    await page.clock.fastForward(CALM_TURNS[i].stepMs);
    await say(page, CALM_TURNS[i].spoken);
    await expect(page.getByTestId("note")).toHaveCount(i + 1, { timeout: 15_000 });
  }
  await expect(page.getByTestId("live-strip")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("listen-bar")).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  await page.locator('[data-testid="listening"]').screenshot({
    path: path.join(OUT, "onboarding-listening.png"),
    animations: "disabled",
  });
});

test("capture real STOP screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  for (const line of SAMPLE_LINES) await say(page, line);
  await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.locator('[data-testid="listening"]').screenshot({
    path: path.join(OUT, "onboarding-stop.png"),
    animations: "disabled",
  });
});
