import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor } from "./listening-script";

// Issue 164 (slices 46 and 65), re-targeted to V4 for main-green: on phones 320px wide at 175%
// and 200% a problem (c or d) shows in the warning space. V4 scrolls the call body at 175-200%
// (data-fits=false by design): the invariants kept are nothing clipped sideways, no mid-word
// breaks, the card text with the hang-up guidance, Try again (never behind the bottom bar) and
// the newest note all reachable. The "Say this"/"I said it" reminder cells are RETIRED (feature
// removed, planner ruling G4); the 1bc6e1a snapshot guard cells are RETIRED too (superseded by
// tests/56 problem matrix and these fit cells).

type State = "c" | "d";
type Contrast = "normal" | "high";

async function open(page: Page, w: number, h: number, textStep: number, contrast: Contrast, state: State) {
  await page.setViewportSize({ width: w, height: h });
  await seedSettings(page, { textStep, contrast });
  await routeChecks(page, sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  await page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem(k), state);
  await expect(page.getByTestId(`problem-${state}`)).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(900);
}

const CELLS: Array<{ w: number; h: number; step: number; state: State }> = [];
for (const [w, h] of [
  [320, 568],
  [320, 640],
] as const)
  for (const step of [3, 4]) for (const state of ["c", "d"] as const) CELLS.push({ w, h, step, state });
// V4 (G4): the "Say this"/"I said it" reminder is gone; its reminder cells are retired.


for (const cell of CELLS)
  for (const contrast of ["normal", "high"] as const) {
    const id = `${cell.w}x${cell.h}-s${cell.step}-${contrast}-${cell.state}`;
    test(`fits: ${id}`, async ({ page }) => {
      await open(page, cell.w, cell.h, cell.step, contrast, cell.state);
      const root = page.getByTestId("listening");
      const m = await page.evaluate(() => {
        const advice = document.querySelector<HTMLElement>("[data-advice]")!;
        const card = document.querySelector<HTMLElement>(".problem-card");
        const css = getComputedStyle(document.documentElement);
        const full = parseFloat(css.getPropertyValue("--font-body")) * parseFloat(css.getPropertyValue("--text-scale"));
        const box = (sel: string) => {
          const e = document.querySelector<HTMLElement>(sel);
          if (!e) return null;
          const r = e.getBoundingClientRect();
          const cs = getComputedStyle(e);
          return { h: r.height, fs: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight), visible: r.height > 1 && cs.display !== "none" && cs.visibility !== "hidden" && r.bottom <= innerHeight + 0.5 };
        };
        return {
          full,
          advice: advice.scrollHeight - advice.clientHeight,
          card: card ? card.scrollHeight - card.clientHeight : 0,
          cardX: card ? card.scrollWidth - card.clientWidth : 0,
          page: document.documentElement.scrollHeight - innerHeight,
          ovx: document.documentElement.scrollWidth - innerWidth,
          title: box(".problem-title"),
          tryAgain: box(".problem-try-again"),
          reminderLine: box(".reminder-line"),
          saidIt: box(".reminder-button"),
          newest: box("[data-testid=note]:last-child"),
        };
      });
      // V4 (planner main-green ruling): at 175-200% the call body scrolls, so data-fits is
      // false by design. The invariants kept: nothing clipped sideways, no mid-word breaks,
      // the card text (with the hang-up guidance), Try again and the newest note are reachable,
      // and Try again is never hidden behind the bottom bar.
      expect(m.cardX).toBeLessThanOrEqual(1);
      expect(m.page).toBe(0);
      expect(m.ovx).toBe(0);
      await expect(page.locator('[data-testid="problem-' + cell.state + '"]')).toContainText(/hang up and call back/i);
      const body = page.locator("[data-listening-body]");
      expect(await body.evaluate((el) => getComputedStyle(el).overflowY)).toMatch(/auto|scroll/);
      const tryAgain = page.getByRole("button", { name: "Try again" });
      await tryAgain.scrollIntoViewIfNeeded();
      const box = await page.evaluate(() => {
        const btn = document.querySelector<HTMLElement>(".problem-try-again")!;
        const r = btn.getBoundingClientRect();
        const bar = document.querySelector<HTMLElement>('[data-testid="listen-bar"]');
        const barTop = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().top : window.innerHeight;
        const title = document.querySelector<HTMLElement>(".problem-title")!;
        const tr = title.getBoundingClientRect();
        return {
          btnIn: r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5,
          aboveBar: r.bottom <= barTop + 0.5,
          btnH: r.height,
          titleReachable: tr.width > 0 && getComputedStyle(title).display !== "none",
          newest: !!document.querySelector("[data-testid=note]:last-child"),
        };
      });
      expect(box.btnIn, "Try again is reachable by scroll").toBe(true);
      expect(box.aboveBar, "Try again is never hidden behind the bottom bar").toBe(true);
      expect(box.btnH).toBeGreaterThanOrEqual(44);
      expect(box.titleReachable).toBe(true);
      expect(box.newest, "notes stay visible below the card").toBe(true);
      // No mid-word break anywhere, except (PR 142 rule (a)) inside a problem-title word that is
      // wider than the title's whole line.
      const breaks = await midWordBreaks(page);
      const allowed = await page.evaluate((words) => {
        const span = document.querySelector<HTMLElement>(".problem-title > span");
        if (!span) return [] as string[];
        const line = span.clientWidth;
        return words.filter((w) => {
          if (!(span.textContent ?? "").includes(w)) return false;
          const probe = document.createElement("span");
          probe.style.whiteSpace = "nowrap";
          probe.textContent = w;
          span.appendChild(probe);
          const wide = probe.getBoundingClientRect().width;
          probe.remove();
          return wide > line;
        });
      }, breaks.map((b) => b.replace("|", "")));
      expect(breaks.filter((b) => !allowed.includes(b.replace("|", "")))).toEqual([]);
    });
  }

// Retired: the 1bc6e1a snapshot guard cells (stale since V3; superseded by tests/56 problem
// matrix and the V4 fit cells above) and the reminder-only cells ("I said it" brings the Notes
// back; 1366x480 with the reminder) — the reminder was removed in V4 (G4).
