import { waitForWarningScrollHold } from "./helpers";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SARAH, say, settledCallPress } from "./listening-script";

// V5 section 11: the problem occupies the single status card, even before
// the recording reminder is acknowledged. At 175–200% the call body scrolls;
// keep the text, retry and newest note reachable without horizontal overflow.

type State = "c" | "d";
type Contrast = "normal" | "high";

async function open(page: Page, w: number, h: number, textStep: number, contrast: Contrast, state: State, reminder: boolean) {
  await page.setViewportSize({ width: w, height: h });
  await seedSettings(page, { textStep, contrast });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH, reminder });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem(k), state);
  await expect(page.getByTestId(`problem-${state}`)).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(900);
}

const CELLS: Array<{ w: number; h: number; step: number; state: State; reminder: boolean }> = [];
for (const [w, h] of [
  [320, 568],
  [320, 640],
] as const)
  for (const step of [3, 4]) for (const state of ["c", "d"] as const) for (const reminder of [false, true]) CELLS.push({ w, h, step, state, reminder });

for (const cell of CELLS)
  for (const contrast of ["normal", "high"] as const) {
    const id = `${cell.w}x${cell.h}-s${cell.step}-${contrast}-${cell.state}${cell.reminder ? "-reminder" : ""}`;
    test(`fits: ${id}`, async ({ page }) => {
      await open(page, cell.w, cell.h, cell.step, contrast, cell.state, cell.reminder);
      const card = page.getByTestId(`problem-${cell.state}`);
      await expect(card).toContainText(/hang up and call back/i);
      await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
      await expect(page.getByTestId("said-it")).toHaveCount(0);
      const body = page.locator("[data-listening-body]");
      expect(await body.evaluate(element => getComputedStyle(element).overflowY)).toMatch(/auto|scroll/);
      expect(await card.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
      if (cell.step === 4) {
        await expect(card).toHaveCSS("width", "304px");
        await expect(card).toHaveCSS("padding", "12px");
        if (cell.h === 568 && contrast === "normal" && !cell.reminder) {
          const measurement = await card.evaluate(element => {
            const heading = element.querySelector("h2")!;
            const text = heading.firstChild!;
            const words = [...(text.textContent ?? "").matchAll(/\S+/g)].map(match => {
              const range = document.createRange();
              range.setStart(text, match.index!); range.setEnd(text, match.index! + match[0].length);
              return { word: match[0], width: Math.round(range.getBoundingClientRect().width * 10) / 10 };
            }).sort((a, b) => b.width - a.width);
            const css = getComputedStyle(element);
            return { width: element.getBoundingClientRect().width, padding: css.padding, wordWidth: element.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight), longest: words[0], overflow: element.scrollWidth - element.clientWidth };
          });
          console.log(`V5 320/200 problem-${cell.state}`, JSON.stringify(measurement));
          expect(measurement.longest.width).toBeLessThanOrEqual(measurement.wordWidth);
        }
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBe(0);
      const tryAgain = page.getByTestId("listening-try-again");
      await expect(tryAgain).toBeInViewport({ ratio: 0.99 });
      await expect(tryAgain).toHaveCSS("min-height", "56px");
      const stop = page.getByTestId("stop-listening");
      await expect(stop).toBeInViewport({ ratio: 0.99 });
      expect(await tryAgain.evaluate(element => {
        const r = element.getBoundingClientRect();
        return element.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), "Try again is not covered").toBe(true);
      await waitForWarningScrollHold(page);
      await card.getByRole("heading").scrollIntoViewIfNeeded();
      await expect(card.getByRole("heading")).toBeInViewport();
      const newest = page.getByTestId("note").last();
      await waitForWarningScrollHold(page);
      await newest.scrollIntoViewIfNeeded();
      await expect(newest).toBeInViewport();
      expect(await midWordBreaks(page)).toEqual([]);
      if (cell.reminder) {
        await settledCallPress(tryAgain);
        await expect(page.getByTestId("recording-reminder")).toContainText("Just so you know, this call is being recorded.");
        await expect(page.getByTestId("said-it")).toBeInViewport({ ratio: 0.99 });
      }
    });
  }

// Retired: the 1bc6e1a snapshot guard cells (stale since V3; superseded by tests/56 problem
// matrix and the V4 fit cells above). The reminder on its own, "I said it" and 1366x480 are in
// tests/466-say-this-first.spec.ts.
