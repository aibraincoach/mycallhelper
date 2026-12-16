import { expect, test } from "./fixtures";
import { APP, proofPath, seedSettings } from "./helpers";
import { SUMMARY_FAILED } from "../lib/summary/display";

const PROOF_ROOT =
  process.env.SLICE_08_PROOF_DIR ?? proofPath("slice-08").replace(/\/slice-08$/, "");

const MATRIX: Array<{ tag: string; width: number; height: number; textStep: number; contrast: "normal" | "high" }> = [
  { tag: "1180x820-100-normal", width: 1180, height: 820, textStep: 0, contrast: "normal" },
  { tag: "1180x820-200-normal", width: 1180, height: 820, textStep: 4, contrast: "normal" },
  { tag: "360x780-100-normal", width: 360, height: 780, textStep: 0, contrast: "normal" },
  { tag: "360x780-200-normal", width: 360, height: 780, textStep: 4, contrast: "normal" },
];

const FILLED_CALL = {
  id: "proof-summary-filled",
  startTime: "2026-12-15T11:30:00.000Z",
  length: 360,
  title: 'Call from "Public Mobile support"',
  about: [
    "Kevin said he was from Public Mobile billing.",
    "He asked for a verification code sent by text.",
    "The appointment was confirmed for Thursday at 2 pm.",
  ],
  notes: [],
  fullText:
    'Caller: Hi, this is Kevin from Public Mobile billing. We need the code that was just sent to your phone. Please read it to me now.',
  verdict: "careful" as const,
  reasons: [
    {
      quote: "read it to me now",
      why: "Asking for a code sent to your phone is a common scam pattern.",
    },
  ],
  todoStates: {
    "If you gave out any information, call your bank using the number on your card.": false,
    "Call Public Mobile back using the number on your bill, not this number.": false,
  },
  falseAlarm: false,
  hungUp: false,
};

async function captureCallScreen(
  page: import("@playwright/test").Page,
  url: string,
  fileName: string,
  cell: (typeof MATRIX)[number],
) {
  await seedSettings(page, { textStep: cell.textStep, contrast: cell.contrast });
  await page.setViewportSize({ width: cell.width, height: cell.height });
  await page.goto(url);
  await page.screenshot({ path: `${PROOF_ROOT}/${fileName}`, fullPage: true });
}

test.describe("slice 08 proof captures", () => {
  test("after: summary-filled call screen", async ({ page }) => {
    await page.goto(APP);
    await page.evaluate(async (call) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall(call);
    }, FILLED_CALL);
    for (const cell of MATRIX) {
      await captureCallScreen(
        page,
        `${APP}call?id=${FILLED_CALL.id}`,
        `after-summary-${cell.tag}.png`,
        cell,
      );
    }
  });

  test.use({
    allowedConsoleErrors: [/Failed to load resource: the server responded with a status of 503/],
  });

  test("failure path: summary API down, full text saved", async ({ page }) => {
    await page.route("**/mycallhelper/api/summary", (route) =>
      route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ ok: false }) }),
    );
    await page.goto(APP);
    await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      await db.putCall({
        id: "proof-summary-fail",
        startTime: new Date().toISOString(),
        length: 90,
        title: "",
        about: [],
        notes: [],
        fullText: "They asked me to install AnyDesk and read them the code from my phone.",
        verdict: "stop",
        reasons: [],
        todoStates: {},
        falseAlarm: false,
        hungUp: false,
      });
    });
    await seedSettings(page, { textStep: 0, contrast: "normal" });
    await page.setViewportSize({ width: 1180, height: 820 });
    await page.goto(`${APP}call?id=proof-summary-fail&writing=1`);
    await expect(page.getByTestId("summary-failed")).toHaveText(SUMMARY_FAILED, { timeout: 15_000 });
    // #77: "saved below" is true on the Summary tab itself, without switching tabs.
    await expect(page.getByTestId("failed-summary-full-text")).toContainText("AnyDesk");
    await page.screenshot({ path: `${PROOF_ROOT}/failure-summary-1180x820.png`, fullPage: true });
    const record = await page.evaluate(async () => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      return db.getCall("proof-summary-fail");
    });
    expect(record.summaryFailed).toBe(true);
    expect(record.fullText).toContain("AnyDesk");
  });
});