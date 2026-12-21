import path from "node:path";
import { expect, test } from "./fixtures";
import { APP, MY_CALLS, seedSettings, waitForHydration } from "./helpers";
import type { ProblemKind } from "../lib/listening/audio-source";

const PROOF_ROOT =
  process.env.DESIGN_PORT_WAVE8_PROOF_DIR ??
  path.join(__dirname, "..", "proof", "design-port", "wave-8");

const MATRIX = [
  { tag: "1280-normal", width: 1280, height: 1000, textStep: 0 },
  { tag: "1280-xl", width: 1280, height: 1000, textStep: 4 },
  { tag: "360-normal", width: 360, height: 800, textStep: 0 },
  { tag: "360-xl", width: 360, height: 1100, textStep: 4 },
] as const;

const KINDS: ProblemKind[] = ["a", "b", "c", "d", "e"];

test.describe("design port wave 8 problems proof", () => {
  for (const kind of KINDS) {
    test(`problem ${kind} at 1280 and 360`, async ({ page }) => {
      await page.goto(MY_CALLS);
      await waitForHydration(page);
      for (const cell of MATRIX) {
        await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
        await page.setViewportSize({ width: cell.width, height: cell.height });
        await page.goto(`${APP}problem?kind=${kind}`);
        await waitForHydration(page);
        await expect(page.getByTestId("problem-page")).toBeVisible();
        await expect(page.getByTestId(`problem-${kind}`)).toBeVisible();
        await page.screenshot({
          path: `${PROOF_ROOT}/app-problem-${kind}-${cell.tag}.png`,
          fullPage: true,
        });
      }
    });
  }
});