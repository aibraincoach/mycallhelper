import { expect, test } from "./fixtures";
import { proofPath, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say } from "./listening-script";

// Issue 414: before/after captures of the calm and Be careful screens in wide
// short windows. PREFIX=before on main, PREFIX=after on the branch. After the
// 0.6 s fade: mid-fade captures look washed out.
const PREFIX = process.env.PREFIX ?? "after";
const CELLS = [
  { width: 1151, height: 691, pct: 100, textStep: 0 },
  { width: 1151, height: 691, pct: 200, textStep: 4 },
  { width: 1366, height: 480, pct: 100, textStep: 0 },
  { width: 1366, height: 480, pct: 200, textStep: 4 },
] as const;
const STATES = [
  { name: "", lines: 1, testId: "tip-card" },
  { name: "careful-", lines: 2, testId: "status-careful" },
  { name: "stop-", lines: SAMPLE_LINES.length, testId: "status-stop" },
];

async function settled(page: import("@playwright/test").Page): Promise<void> {
  await page.waitForFunction(
    () => document.getAnimations().every((a) => a.playState === "finished" || a.playState === "idle"),
    null,
    { timeout: 15_000 },
  );
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

test.describe("414 short window proof", () => {
  for (const cell of CELLS)
    for (const state of STATES)
      test(`${state.name || "calm-"}${cell.width}x${cell.height} at ${cell.pct}%`, async ({ page }) => {
        await page.setViewportSize({ width: cell.width, height: cell.height });
        await seedSettings(page, { textStep: cell.textStep, contrast: "normal" });
        await routeChecks(page, sampleReply);
        await openScripted(page, { helper: SARAH });
        for (const line of SAMPLE_LINES.slice(0, state.lines)) await say(page, line);
        await expect(page.getByTestId(state.testId)).toBeVisible({ timeout: 10_000 });
        await settled(page);
        await page.screenshot({ path: proofPath(`414-short-window/${PREFIX}-${state.name}${cell.width}x${cell.height}-${cell.pct}.png`) });
      });
});
