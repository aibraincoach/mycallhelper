import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { APP, seedSettings, waitForHydration } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Slice 15 (#71). Captures every routed screen across 1280x820 / 360x780 x
// normal / high contrast so a before run (main) and an after run (the token
// branch) can be compared pixel for pixel. Output goes to COLOR_PARITY_DIR;
// scripts/color-parity-diff.mjs compares two such directories byte for byte.
// Skipped unless COLOR_PARITY_DIR is set, so a normal `npm test` is unaffected.

const OUT = process.env.COLOR_PARITY_DIR;
test.skip(!OUT, "set COLOR_PARITY_DIR to capture the colour-parity matrix");

const SIZES = [
  { tag: "1280", width: 1280, height: 820 },
  { tag: "360", width: 360, height: 780 },
] as const;
const CONTRASTS = ["normal", "high"] as const;

function call(id: string, verdict: "ok" | "careful" | "stop", title: string) {
  return {
    id,
    startTime: "2026-12-16T18:30:00.000Z",
    length: 360,
    title,
    about: ["Appointment moved to Thursday at 2 pm."],
    notes: [],
    fullText: "Caller: Install AnyDesk and read the code we texted.",
    verdict,
    reasons:
      verdict === "ok"
        ? []
        : [{ quote: "Read me the code we just texted you", why: "That code unlocks my account" }],
    todoStates: { "Call your bank using the number on your card.": false },
    falseAlarm: false,
    hungUp: verdict === "stop",
  };
}
const CALLS = [call("parity-ok", "ok", "Dr. Patel's office"), call("parity-careful", "careful", 'Call from "Bank security"'), call("parity-stop", "stop", 'Call from "Public Mobile support"')];

async function shot(page: Page, name: string) {
  fs.mkdirSync(OUT!, { recursive: true });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: path.join(OUT!, `${name}.png`), fullPage: true, animations: "disabled", caret: "hide" });
}

async function seedDb(page: Page) {
  await page.goto(APP);
  await waitForHydration(page);
  await page.evaluate(
    async ({ calls, helper }) => {
      const db = (window as unknown as { __myCallHelperDb: any }).__myCallHelperDb;
      for (const c of await db.getAllCalls()) await db.deleteCall(c.id);
      await db.setHelper(helper);
      for (const c of calls) await db.putCall(c);
    },
    { calls: CALLS, helper: SARAH },
  );
}

for (const size of SIZES)
  for (const contrast of CONTRASTS) {
    const cell = `${size.tag}-${contrast}`;
    test.describe(`parity ${cell}`, () => {
      // Frozen clock (call timer, "Emailed at" time) and reduced motion (the
      // top-bar sound bars) so two runs on the same code are byte-identical.
      test.use({ viewport: { width: size.width, height: size.height }, reducedMotion: "reduce" });
      test.beforeEach(async ({ page }) => {
        await page.clock.setFixedTime(new Date("2026-12-16T09:58:00"));
      });

      test("welcome (first visit) and welcome edit", async ({ page, context }) => {
        await context.clearCookies();
        await page.addInitScript(() => {
          try {
            window.localStorage.removeItem("mch.firstVisitDone");
          } catch {}
        });
        await seedSettings(page, { textStep: 0, contrast });
        await page.goto(`${APP}welcome`);
        await waitForHydration(page);
        await shot(page, `welcome-${cell}`);
      });

      test("welcome edit, my calls, summaries, problems, allow-microphone", async ({ page }) => {
        await seedSettings(page, { textStep: 0, contrast });
        await seedDb(page);
        await page.goto(`${APP}welcome?mode=edit`);
        await waitForHydration(page);
        await shot(page, `welcome-edit-${cell}`);
        await page.goto(APP);
        await waitForHydration(page);
        await expect(page.getByTestId("call-row-label").first()).toBeVisible();
        await shot(page, `my-calls-${cell}`);
        for (const c of CALLS) {
          await page.goto(`${APP}call?id=${c.id}`);
          await waitForHydration(page);
          await expect(page.getByTestId("call-summary")).toBeVisible();
          await shot(page, `summary-${c.verdict}-${cell}`);
        }
        for (const kind of ["a", "b", "c", "d", "e"]) {
          await page.goto(`${APP}problem?kind=${kind}`);
          await waitForHydration(page);
          await expect(page.getByTestId("problem-page")).toBeVisible();
          await shot(page, `problem-${kind}-${cell}`);
        }
        await page.goto(`${APP}allow-microphone`);
        await waitForHydration(page);
        await shot(page, `allow-microphone-${cell}`);
      });

      for (const [state, lines] of [["calm", 1], ["careful", 2], ["stop", 5]] as const) {
        test(`listening ${state}`, async ({ page }) => {
          await seedSettings(page, { textStep: 0, contrast });
          await routeChecks(page, sampleReply);
          await openScripted(page, { helper: SARAH });
          for (const line of SAMPLE_LINES.slice(0, lines)) await say(page, line);
          await expect(page.getByTestId(state === "calm" ? "advice" : `status-${state}`)).toBeVisible({ timeout: 10_000 });
          await page.waitForTimeout(500);
          await shot(page, `listening-${state}-${cell}`);
        });
      }
    });
  }
