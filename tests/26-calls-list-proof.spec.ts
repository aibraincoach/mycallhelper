import { expect, test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";

const PROOF_ROOT =
  process.env.SLICE_09A_PROOF_DIR ?? proofPath("slice-09a").replace(/\/slice-09a$/, "");

const MATRIX = [
  { tag: "1180x820-100-normal", width: 1180, height: 820, textStep: 0 },
  { tag: "1180x820-200-normal", width: 1180, height: 820, textStep: 4 },
  { tag: "360x780-100-normal", width: 360, height: 780, textStep: 0 },
  { tag: "360x780-200-normal", width: 360, height: 780, textStep: 4 },
] as const;

async function seedListProofCalls(page: import("@playwright/test").Page) {
  const now = Date.now();
  const today = new Date(now).toISOString();
  const yesterday = new Date(now - 86_400_000).toISOString();
  await page.evaluate(
    async ({ todayIso, yesterdayIso }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      for (const call of await db.getAllCalls()) await db.deleteCall(call.id);
      await db.putCall({
        id: "proof-ok",
        startTime: todayIso,
        length: 360,
        title: 'Call from "Doctor office"',
        about: ["Thursday appointment confirmed"],
        notes: [],
        fullText: "Hello, this is the doctor's office confirming your Thursday appointment.",
        verdict: "ok",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        summaryFailed: false,
        checked: true,
      });
      await db.putCall({
        id: "proof-careful",
        startTime: todayIso,
        length: 240,
        title: "Phone company billing call",
        about: ["Asked for a verification code"],
        notes: [],
        fullText: "",
        verdict: "careful",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
      });
      await db.putCall({
        id: "proof-stop",
        startTime: yesterdayIso,
        length: 180,
        title: "Bank fraud line",
        about: [],
        notes: [],
        fullText: "They wanted gift cards immediately.",
        verdict: "stop",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
      });
    },
    { todayIso: today, yesterdayIso: yesterday },
  );
}

test.describe("slice 09a proof captures", () => {
  test("after: My calls list with three verdict labels", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await seedListProofCalls(page);
    await page.reload();
    await waitForHydration(page);
    await expect(page.getByTestId("call-row-label").filter({ hasText: "No warning signs" })).toBeVisible();
    await expect(page.getByTestId("call-row-label").filter({ hasText: "Be careful" })).toBeVisible();
    await expect(page.getByTestId("call-row-label").filter({ hasText: "STOP" })).toBeVisible();
    for (const cell of MATRIX) {
      await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
      await page.setViewportSize({ width: cell.width, height: cell.height });
      await page.reload();
      await waitForHydration(page);
      await page.screenshot({ path: `${PROOF_ROOT}/after-calls-list-${cell.tag}.png`, fullPage: true });
    }
  });
});