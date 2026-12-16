import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

const PROOF_ROOT =
  process.env.SLICE_13_PROOF_DIR ?? path.join(__dirname, "..", "proof", "slice-13");

const MATRIX = [
  { tag: "1280-normal", width: 1280, height: 1340, textStep: 0 },
  { tag: "1280-xl", width: 1280, height: 1340, textStep: 4 },
  { tag: "360-normal", width: 360, height: 900, textStep: 0 },
  { tag: "360-xl", width: 360, height: 1200, textStep: 4 },
] as const;

const SUMMARY_CALL = {
  id: "slice13-proof-summary",
  // Within the last 24 h, or the summary hides Email (#82).
  startTime: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  length: 360,
  title: 'Call from "Public Mobile support"',
  about: ["Wanted a code"],
  notes: [],
  fullText: "Caller: Read me the code.",
  verdict: "stop" as const,
  reasons: [],
  todoStates: {},
  falseAlarm: false,
  hungUp: true,
  helperEmailedAt: "2026-12-16T18:36:00.000Z",
};

test.describe("slice 13 helper email proof", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/mycallhelper/api/helper-email", async (route) => {
      await route.fulfill({ status: 200, body: JSON.stringify({ ok: true }) });
    });
  });

  test("summary emailed status vs artboard", async ({ page }) => {
    await page.goto(APP);
    await waitForHydration(page);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
      await db.setHelper({ name: "Sarah", email: "delivered@resend.dev", phone: "" });
    }, SUMMARY_CALL);
    for (const cell of MATRIX) {
      await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
      await page.setViewportSize({ width: cell.width, height: cell.height });
      await page.goto(`${APP}call?id=${SUMMARY_CALL.id}`);
      await waitForHydration(page);
      await expect(page.getByTestId("email-helper-status")).toContainText("Emailed to Sarah at");
      await page.screenshot({ path: `${PROOF_ROOT}/summary-emailed-${cell.tag}.png`, fullPage: true });
    }
  });

  test("STOP emailed status vs artboard", async ({ page }) => {
    await routeChecks(page, sampleReply);
    for (const cell of MATRIX) {
      await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
      await page.setViewportSize({ width: cell.width, height: cell.height });
      await openScripted(page, { helper: { ...SARAH, email: "delivered@resend.dev" } });
      for (const line of SAMPLE_LINES.slice(0, 3)) await say(page, line);
      await say(page, SAMPLE_LINES[3]);
      await expect(page.getByTestId("stop-email-status")).toContainText("I emailed Sarah at", { timeout: 15_000 });
      await page.screenshot({ path: `${PROOF_ROOT}/stop-emailed-${cell.tag}.png`, fullPage: true });
    }
  });
});