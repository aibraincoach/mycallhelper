import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

const PROOF_ROOT =
  process.env.DESIGN_PORT_WAVE3_PROOF_DIR ?? path.join(__dirname, "..", "proof", "design-port", "wave-3");

const MATRIX = [
  { tag: "padl-1180x740-normal", width: 1180, height: 740, textStep: 0, artboard: "PadLHome" },
  { tag: "padp-820x1100-normal", width: 820, height: 1100, textStep: 0, artboard: "PadPHome" },
  { tag: "lap-1366x630-normal", width: 1366, height: 630, textStep: 0, artboard: "LapHome" },
  { tag: "phone-360x700-normal", width: 360, height: 700, textStep: 0, artboard: "PhoneHome" },
  { tag: "padl-1180x740-xl", width: 1180, height: 740, textStep: 4, artboard: "PadLHomeXL" },
  { tag: "padp-820x1100-xl", width: 820, height: 1100, textStep: 4, artboard: "PadPHomeXL" },
  { tag: "lap-1366x630-xl", width: 1366, height: 630, textStep: 4, artboard: "LapHomeXL" },
  { tag: "phone-360x700-xl", width: 360, height: 700, textStep: 4, artboard: "PhoneHomeXL" },
] as const;

async function seedCanvasDemoCalls(page: import("@playwright/test").Page) {
  const now = Date.now();
  const today = new Date(now).toISOString();
  await page.evaluate(async (todayIso) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
    await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "" });
    await db.putCall({
      id: "canvas-stop",
      startTime: todayIso,
      length: 360,
      title: 'Call from "the phone company"',
      about: ["Wanted me to install an app and read out a code. I hung up."],
      notes: [],
      fullText: "",
      verdict: "stop",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
    });
    await db.putCall({
      id: "canvas-ok",
      startTime: todayIso,
      length: 360,
      title: "Dr. Patel's office",
      about: ["Appointment moved to Thursday at 2 pm."],
      notes: [],
      fullText: "Hello, this is Dr. Patel's office. Your appointment moved to Thursday at 2 pm.",
      verdict: "ok",
      reasons: [],
      todoStates: {},
      falseAlarm: false,
      hungUp: false,
      summaryFailed: false,
    });
  }, today);
}

test.describe("design port wave 3 proof", () => {
  test("My calls matches canvas demo content at four sizes", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await seedCanvasDemoCalls(page);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-row-label").filter({ hasText: "Scam warning" })).toBeVisible();
    await expect(page.getByTestId("call-row-label").filter({ hasText: "No warning signs" })).toBeVisible();
    for (const cell of MATRIX) {
      await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
      await page.setViewportSize({ width: cell.width, height: cell.height });
      await page.reload();
      await waitForHydration(page);
      await page.screenshot({
        path: `${PROOF_ROOT}/app-${cell.tag}.png`,
        fullPage: true,
      });
    }
  });
});