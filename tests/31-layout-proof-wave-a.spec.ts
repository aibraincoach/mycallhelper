import { expect, test } from "./fixtures";
import { APP, MY_CALLS, midWordBreaks, seedSettings, waitForHydration } from "./helpers";
import {
  readLayoutMetrics,
  verticalClipping,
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

const WELCOME = APP;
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
    summaryFailed: false,
  },
];

const SUMMARY_CALL_ID = "layout-call-stop";

// Slice 24 R4: a calm summary (layout-call-ok above), a Be careful call and a failed summary.
const R4_CALLS = [
  {
    ...SEEDED_CALLS[1],
    id: "layout-call-careful",
    title: 'Call from "the phone company"', // Slice 34 (issue 125): a realistic title again
    about: ["Said the account would be cut off today.", "Offered a credit."],
    fullText: "Caller: Your account will be cut off today unless you act now.",
    verdict: "careful" as const,
    reasons: [{ quote: "cut off today", why: "Real companies don't rush you like this." }],
  },
  {
    ...SEEDED_CALLS[0],
    id: "layout-call-failed",
    title: "",
    about: [],
    reasons: [],
    summaryFailed: true,
  },
];

async function seedR4Calls(page: import("@playwright/test").Page): Promise<void> {
  await seedIndexedDb(page);
  await page.evaluate(async (calls) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    for (const call of calls) await db.putCall(call);
  }, R4_CALLS);
}

/** /demo shows its start screen only when audio waits for a press: model that (see tests/43). */
async function holdAudioUntilPress(page: import("@playwright/test").Page): Promise<void> {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    let pressed = false;
    window.addEventListener("click", (e) => {
      if (e.isTrusted) pressed = true;
    }, true);
    window.AudioContext = class extends Orig {
      constructor(options?: AudioContextOptions) {
        super(options);
        if (!pressed) void super.suspend();
      }
      get state(): AudioContextState {
        return pressed ? super.state : "suspended";
      }
      resume(): Promise<void> {
        return pressed ? super.resume() : new Promise(() => {});
      }
    } as typeof AudioContext;
  });
}

async function seedIndexedDb(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(MY_CALLS);
  await waitForHydration(page);
  await page.evaluate(async (calls) => {
    const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
    await db.setHelper({ name: "Sarah", email: "sarah@example.com" });
    for (const call of calls) await db.putCall(call);
  }, SEEDED_CALLS);
}

type Combo = { step: number; label: string; contrast: (typeof LAYOUT_CONTRASTS)[number] };
const ALL_COMBOS: Combo[] = LAYOUT_TEXT_STEPS.flatMap((t) => LAYOUT_CONTRASTS.map((contrast) => ({ ...t, contrast })));
/** Slice 24 R4: 100% and 200% in normal contrast, plus high contrast at 100%. */
const R4_COMBOS: Combo[] = [
  { step: 0, label: "100", contrast: "normal" },
  { step: 4, label: "200", contrast: "normal" },
  { step: 0, label: "100", contrast: "high" },
];

function defineLayoutMatrix(
  screenId: string,
  path: string,
  anchorTestId: string,
  options: {
    beforeNavigate?: (page: import("@playwright/test").Page) => Promise<void>;
    /** After the anchor shows; return false to skip a cell where the screen does not exist. */
    afterNavigate?: (page: import("@playwright/test").Page) => Promise<boolean | void>;
    combos?: Combo[];
  } = {},
): void {
  for (const surface of LAYOUT_SURFACES) {
    for (const combo of options.combos ?? ALL_COMBOS) {
      const textStep = combo;
      const contrast = combo.contrast;
      {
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
          if (options.afterNavigate && (await options.afterNavigate(page)) === false) {
            test.skip(true, "this screen does not exist at this size");
          }

          try {
            const metrics = await readLayoutMetrics(page);
            expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
            if (metrics.barMetrics) {
              expect(metrics.barMetrics.barHeight).toBeCloseTo(72,0);
              expect(metrics.barMetrics.barScroll).toBeLessThanOrEqual(metrics.barMetrics.barClient+1);
            }
            const topBar = page.getByTestId("top-bar");
            if (await topBar.isVisible()) {
              const geometry = await topBar.evaluate(header => {
                const bounds = header.getBoundingClientRect();
                const nav = header.querySelector("nav")!;
                const cluster = nav.getBoundingClientRect();
                const controls = [...header.querySelectorAll<HTMLElement>("a[href], button")]
                  .filter(el => el.getClientRects().length && getComputedStyle(el).visibility === "visible" && !el.closest('[data-testid="readability-controls"]'))
                  .map(el => {
                    const rect = el.getBoundingClientRect();
                    return { name: el.dataset.testid || el.textContent?.trim(), inNav: nav.contains(el),
                      left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom };
                  });
                const contained=controls.every(r=>r.left>=bounds.left-.5&&r.right<=bounds.right+.5&&r.top>=bounds.top-.5&&r.bottom<=bounds.bottom+.5&&
                  (!r.inNav||(r.left>=cluster.left-.5&&r.right<=cluster.right+.5)));
                const overlaps=[];
                for(let i=0;i<controls.length;i++)for(let j=i+1;j<controls.length;j++){
                  const a=controls[i],b=controls[j];
                  if(a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5)overlaps.push([a.name,b.name]);
                }
                return {contained,overlaps,controls};
              });
              expect(geometry.contained,JSON.stringify(geometry)).toBe(true);
              expect(geometry.overlaps,JSON.stringify(geometry)).toEqual([]);
            }
            if(screenId==="summary"||screenId==="summary-failed"){
              const bank=page.getByRole("checkbox",{name:"If you shared any information, please call your bank on the number on your card."});
              await expect(bank).toBeVisible();
              await expect(bank.locator("..")).toBeVisible();
            }
            for (const control of await page.locator("[data-v5-button]:visible").all()) {
              const box=(await control.boundingBox())!;
              expect(box.height).toBeGreaterThanOrEqual(55.5);
              expect(box.x).toBeGreaterThanOrEqual(-0.5);
              expect(box.x+box.width).toBeLessThanOrEqual(surface.width+0.5);
            }
            expect(await midWordBreaks(page)).toEqual([]);
            expect(await verticalClipping(page)).toEqual([]);
            for (const label of await page.locator("label:has(input[type=checkbox]):visible").all()) {
              const box = (await label.boundingBox())!;
              expect(box.width).toBeGreaterThanOrEqual(44);
              expect(box.height).toBeGreaterThanOrEqual(44);
            }
            for (const label of metrics.labels.filter(label=>label.visible)) expect(label.clipped,label.text ?? "").toBe(false);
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
    // Issue 263: the first-visit Welcome is the one-page front page (the person form is edit mode).
    defineLayoutMatrix("welcome", WELCOME, "front-page");
  });

  test.describe("my-calls", () => {
    test.use({ returningVisitor: true });
    defineLayoutMatrix("my-calls", MY_CALLS, "start-card", {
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

  // Slice 24 (#83) R4: the screens the first matrix skipped.
  for (const kind of ["a", "b", "c", "d", "e"]) {
    test.describe(`problem-${kind}`, () => {
      test.use({ returningVisitor: true });
      defineLayoutMatrix(`problem-${kind}`, `${APP}problem?kind=${kind}`, "problem-page", { combos: R4_COMBOS });
    });
  }

  test.describe("my-calls-empty", () => {
    test.use({ returningVisitor: true });
    defineLayoutMatrix("my-calls-empty", MY_CALLS, "call-list-empty", { combos: R4_COMBOS });
  });

  test.describe("welcome-edit", () => {
    test.use({ returningVisitor: true });
    defineLayoutMatrix("welcome-edit", `${APP}welcome?mode=edit`, "helper-form", { combos: R4_COMBOS });
  });

  for (const [screen, id] of [
    ["summary-calm", "layout-call-ok"],
    ["summary-careful", "layout-call-careful"],
    ["summary-failed", "layout-call-failed"],
  ] as const) {
    test.describe(screen, () => {
      test.use({ returningVisitor: true });
      defineLayoutMatrix(screen, `${APP}call?id=${id}`, "call-summary", { beforeNavigate: seedR4Calls, combos: R4_COMBOS });
    });
  }

  test.describe("demo-start", () => {
    test.use({ returningVisitor: true });
    defineLayoutMatrix("demo-start", `${APP}demo`, "demo-start-screen", { beforeNavigate: holdAudioUntilPress, combos: R4_COMBOS });
  });

  test.describe("text-size-panel", () => {
    test.use({ returningVisitor: true });
    defineLayoutMatrix("text-size-panel", MY_CALLS, "start-card", {
      combos: R4_COMBOS,
      // The panel exists only where the controls are folded behind "Text size".
      afterNavigate: async (page) => {
        const trigger = page.getByTestId("text-size-trigger");
        if (!(await trigger.isVisible())) return false;
        await trigger.click();
        await expect(page.getByTestId("readability-controls")).toHaveAttribute("data-open", "true");
      },
    });
  });
});