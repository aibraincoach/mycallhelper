import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";

const PROOF_ROOT =
  process.env.DESIGN_PORT_WAVE7_PROOF_DIR ??
  path.join(__dirname, "..", "proof", "design-port", "wave-7");

const MATRIX = [
  { tag: "1280-normal", width: 1280, height: 1340, textStep: 0 },
  { tag: "1280-xl", width: 1280, height: 1340, textStep: 4 },
  { tag: "360-normal", width: 360, height: 900, textStep: 0 },
  { tag: "360-xl", width: 360, height: 1200, textStep: 4 },
] as const;

const CALLS = {
  ok: {
    id: "wave7-proof-ok",
    startTime: "2026-12-16T18:30:00.000Z",
    length: 360,
    title: "Dr. Patel's office",
    about: ["Appointment moved to Thursday at 2 pm."],
    notes: [],
    fullText: "Office: Your visit is Thursday at two.",
    verdict: "ok" as const,
    reasons: [],
    todoStates: { "Write the new time on your calendar.": false },
    falseAlarm: false,
    hungUp: false,
    summaryFailed: false,
  },
  careful: {
    id: "wave7-proof-careful",
    startTime: "2026-12-16T18:30:00.000Z",
    length: 420,
    title: 'Call from "Bank security"',
    about: ["Caller asked for online banking codes."],
    notes: [],
    fullText: "Caller: We need the code we texted you.",
    verdict: "careful" as const,
    reasons: [{ quote: "read me the code", why: "Banks do not ask for one-time codes on a cold call." }],
    todoStates: { "Call your bank using the number on your card.": false },
    falseAlarm: false,
    hungUp: false,
  },
  stop: {
    id: "wave7-proof-stop",
    startTime: "2026-12-16T18:30:00.000Z",
    length: 360,
    title: 'Call from "the phone company"',
    about: [
      'A man called "Kevin" said he was from the phone company',
      "He wanted me to install AnyDesk and read out a code",
    ],
    notes: [],
    fullText: "Kevin: Install AnyDesk and read the code we texted.",
    verdict: "stop" as const,
    reasons: [
      { quote: "Install AnyDesk so I can fix it", why: "A stranger wanted to control my screen" },
      { quote: "Read me the code we just texted you", why: "That code unlocks my account" },
    ],
    todoStates: {
      "Call the phone company using the number on my bill": false,
    },
    falseAlarm: false,
    hungUp: true,
  },
};

test.describe("design port wave 7 summary proof", () => {
  for (const [verdict, call] of Object.entries(CALLS)) {
    test(`summary UI — ${verdict} at 1280 and 360`, async ({ page }) => {
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      await page.evaluate(async (record) => {
        const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
        await db.putCall(record);
      }, call);
      await page.goto(`${APP}call?id=${call.id}`);
      await waitForHydration(page);
      await expect(page.getByTestId("call-summary")).toBeVisible();
      if (verdict === "stop") {
        await expect(page.getByTestId("hung-up-well-done")).toHaveText("You hung up");
        await expect(page.getByTestId("verdict-card")).toContainText("You hung up. Well done — thank you for trusting me with this call.");
      }
      for (const cell of MATRIX) {
        await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
        await page.setViewportSize({ width: cell.width, height: cell.height });
        await page.reload();
        await waitForHydration(page);
        await page.screenshot({
          path: `${PROOF_ROOT}/app-summary-${verdict}-${cell.tag}.png`,
          fullPage: true,
        });
      }
    });
  }
});