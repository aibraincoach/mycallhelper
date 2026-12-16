import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import {
  assertLayoutCell,
  captureLayoutFailure,
  captureLayoutProof,
  LAYOUT_PROOF_CAPTURE_SUBDIR,
  LAYOUT_CONTRASTS,
  LAYOUT_SURFACES,
  LAYOUT_TEXT_STEPS,
  layoutCellTag,
  recordLayoutResult,
  resetLayoutMatrix,
  type LayoutCell,
  layoutMatrixHasFailures,
  writeLayoutMatrixSummary,
} from "./layout-proof-helpers";

const WELCOME = `${APP}welcome`;
const ALLOW_MIC = `${APP}allow-microphone`;

const SEEDED_CALLS = [
  {
    id: "layout-call-stop",
    startTime: "2026-12-16T15:00:00.000Z",
    length: 420,
    title: 'Call from "Canada Revenue Agency"',
    about: ["Officer Brooks said you owed back taxes.", "He asked for Apple gift card numbers."],
    notes: [],
    fullText: "Caller: This is Officer Brooks from CRA. Buy gift cards and read the numbers now.",
    verdict: "stop" as const,
    reasons: [
      {
        quote: "gift cards",
        why: "Government agencies do not take payment in gift cards.",
      },
    ],
    todoStates: {}, // Slice 19: the app adds the bank to-do on a Scam warning; not seeded.
    falseAlarm: false,
    hungUp: true,
  },
  {
    id: "layout-call-ok",
    startTime: "2026-12-15T19:30:00.000Z",
    length: 180,
    title: 'Call from "Dr. Patel\'s office"',
    about: ["Appointment confirmed for Friday at 10 am."],
    notes: [],
    fullText: "Reception: Your follow-up is Friday at ten.",
    verdict: "ok" as const,
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
  },
];

const SUMMARY_CALL_ID = "layout-call-stop";

async function seedIndexedDb(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(async (calls) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com" });
    for (const call of calls) await db.putCall(call);
  }, SEEDED_CALLS);
}

function defineLayoutMatrix(
  screenId: string,
  path: string,
  anchorTestId: string,
  options: { beforeNavigate?: (page: import("@playwright/test").Page) => Promise<void> } = {},
): void {
  for (const surface of LAYOUT_SURFACES) {
    for (const textStep of LAYOUT_TEXT_STEPS) {
      for (const contrast of LAYOUT_CONTRASTS) {
        const cell: LayoutCell = {
          screen: screenId,
          surface: surface.tag,
          text: textStep.label,
          contrast,
        };
        test(`layout ${layoutCellTag(cell)}`, async ({ page }) => {
          await page.setViewportSize({ width: surface.width, height: surface.height });
          await seedSettings(page, { textStep: textStep.step, contrast });
          if (options.beforeNavigate) await options.beforeNavigate(page);
          await page.goto(path);
          await waitForHydration(page);
          await expect(page.locator("html")).toHaveAttribute("data-contrast", contrast);
          await expect(page.locator("html")).toHaveAttribute("data-text-step", String(textStep.step));
          await expect(page.getByTestId(anchorTestId)).toBeVisible();

          try {
            await assertLayoutCell(page, cell);
            recordLayoutResult(cell, true);
            if (LAYOUT_PROOF_CAPTURE_SUBDIR) {
              await captureLayoutProof(page, cell, LAYOUT_PROOF_CAPTURE_SUBDIR);
            }
          } catch (error) {
            await captureLayoutFailure(page, cell);
            const message = error instanceof Error ? error.message : String(error);
            recordLayoutResult(cell, false, message.slice(0, 200));
          }
        });
      }
    }
  }
}

test.describe.configure({ mode: "serial" });

test.describe("slice 12 wave A — static layout proof (#10)", () => {
  test.beforeAll(() => resetLayoutMatrix());
  test.afterAll(() => {
    writeLayoutMatrixSummary();
    expect(layoutMatrixHasFailures(), "see proof/layout-proof/matrix-summary.txt and failures/").toBe(false);
  });

  test.describe("welcome", () => {
    test.use({ returningVisitor: false });
    defineLayoutMatrix("welcome", WELCOME, "helper-form");
  });

  test.describe("my-calls", () => {
    test.use({ returningVisitor: true });
    defineLayoutMatrix("my-calls", APP, "start-card", {
      beforeNavigate: seedIndexedDb,
    });
  });

  test.describe("allow-mic", () => {
    test.use({ returningVisitor: true });
    defineLayoutMatrix("allow-mic", ALLOW_MIC, "allow-continue");
  });

  test.describe("summary", () => {
    test.use({ returningVisitor: true });
    defineLayoutMatrix("summary", `${APP}call?id=${SUMMARY_CALL_ID}`, "verdict-card", {
      beforeNavigate: seedIndexedDb,
    });
  });
});