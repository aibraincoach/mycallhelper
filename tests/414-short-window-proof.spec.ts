import { expect, test } from "./fixtures";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Issue 414: before/after captures of the calm screen in wide short windows.
// PREFIX=before on main, PREFIX=after on the branch.
const PREFIX = process.env.PREFIX ?? "after";
const CELLS = [
  { width: 1151, height: 691, pct: 100, textStep: 0 },
  { width: 1151, height: 691, pct: 200, textStep: 4 },
  { width: 1366, height: 480, pct: 100, textStep: 0 },
];

test.describe("414 short window proof", () => {
  for (const cell of CELLS) {
    test(`calm ${cell.width}x${cell.height} at ${cell.pct}%`, async ({ page }) => {
      await page.setViewportSize({ width: cell.width, height: cell.height });
      await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
      await routeChecks(page, sampleReply);
      await openScripted(page, { helper: SARAH });
      await say(page, SAMPLE_LINES[0]);
      await expect(page.getByTestId("tip-card")).toBeVisible({ timeout: 10_000 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.screenshot({ path: proofPath(`414-short-window/${PREFIX}-${cell.width}x${cell.height}-${cell.pct}.png`) });
    });
  }
});
