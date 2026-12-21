import { test } from "./fixtures";
import { APP, MY_CALLS, proofPath, seedSettings, waitForHydration } from "./helpers";

const PROOF_ROOT = process.env.SLICE_09B_PROOF_DIR ?? proofPath("slice-09b");

const MATRIX: Array<{ tag: string; width: number; height: number; textStep: number; contrast: "normal" | "high" }> = [
  { tag: "1180x820-100-normal", width: 1180, height: 820, textStep: 0, contrast: "normal" },
  { tag: "1180x820-200-normal", width: 1180, height: 820, textStep: 4, contrast: "normal" },
  { tag: "360x780-100-normal", width: 360, height: 780, textStep: 0, contrast: "normal" },
  { tag: "360x780-200-normal", width: 360, height: 780, textStep: 4, contrast: "normal" },
];

const STOP_CALL = {
  id: "proof-09b-stop",
  startTime: "2026-12-16T11:30:00.000Z",
  length: 360,
  title: 'Call from "Doctor office"',
  about: ["Thursday at 2 pm"],
  notes: [],
  fullText: "Doctor: We need the code from your phone.",
  verdict: "stop" as const,
  reasons: [{ quote: "send a code", why: "Codes are often scams." }],
  todoStates: {}, // Slice 19: the app adds the bank to-do on a Scam warning; not seeded.
  falseAlarm: false,
  hungUp: true,
};

test.describe("slice 09b proof captures", () => {
  test("after: §4.7 summary UI with actions", async ({ page }) => {
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper({ name: "Sarah", email: "sarah@example.com" });
    }, STOP_CALL);
    for (const cell of MATRIX) {
      await seedSettings(page, { textStep: cell.textStep, contrast: cell.contrast });
      await page.setViewportSize({ width: cell.width, height: cell.height });
      await page.goto(`${APP}call?id=${STOP_CALL.id}`);
      await waitForHydration(page);
      await page.screenshot({ path: `${PROOF_ROOT}/after-summary-ui-${cell.tag}.png`, fullPage: true });
    }
  });

  test("after: delete confirm dialog", async ({ page }) => {
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(MY_CALLS);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
    }, STOP_CALL);
    await page.goto(`${APP}call?id=${STOP_CALL.id}`);
    await waitForHydration(page);
    await page.getByTestId("call-more").click();
    await page.getByTestId("delete-call").click();
    await page.screenshot({ path: `${PROOF_ROOT}/after-delete-dialog-1180x820-100-normal.png`, fullPage: true });
  });
});