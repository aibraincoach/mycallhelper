import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { midWordBreaks, seedSettings } from "./helpers";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor } from "./listening-script";

// Issue 164 (slices 46 and 65): on phones 320px wide at 175% and 200%, the listening screen fits
// while a problem (c or d) shows in calm, and in calm with the "Say this" reminder at 320x500.
// The problem cells fit on the large-print look (PR 176) with no extra code. The reminder cells
// use slice 65's spacing (under 360x520 at text steps 3-4 with the reminder up) and the
// designer's 15:46Z ruling: under 520px tall at 175%+, while the reminder shows, Notes shrink to
// their tabs row and the advice takes the freed height; the reminder text and "I said it" stay
// whole. All four reminder cells fit.

type State = "c" | "d" | "reminder";
type Contrast = "normal" | "high";

// Calm with two notes: the second calm line adds a second note (the reminder cells' state).
const calmTwo: ReplyFor = (text) =>
  text.includes("loyal") ? { level: "ok", notes: [SAMPLE_NOTES[0], SAMPLE_NOTES[2]] } : sampleReply(text);

async function open(page: Page, w: number, h: number, textStep: number, contrast: Contrast, state: State) {
  await page.setViewportSize({ width: w, height: h });
  await seedSettings(page, { textStep, contrast });
  await routeChecks(page, state === "reminder" ? calmTwo : sampleReply);
  await openScripted(page, { helper: SARAH });
  await say(page, SAMPLE_LINES[0]);
  if (state === "reminder") {
    await say(page, SAMPLE_LINES[2]);
    await expect(page.getByTestId("note")).toHaveCount(2, { timeout: 10_000 });
    await expect(page.getByTestId("recording-reminder")).toBeVisible({ timeout: 10_000 });
  } else {
    await page.evaluate((k) => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem(k), state);
    await expect(page.getByTestId(`problem-${state}`)).toBeVisible({ timeout: 10_000 });
  }
  await page.waitForTimeout(900);
}

const CELLS: Array<{ w: number; h: number; step: number; state: State }> = [];
for (const [w, h] of [
  [320, 568],
  [320, 640],
] as const)
  for (const step of [3, 4]) for (const state of ["c", "d"] as const) CELLS.push({ w, h, step, state });
for (const step of [3, 4]) CELLS.push({ w: 320, h: 500, step, state: "reminder" });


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
      await expect(root).toHaveAttribute("data-fits", "true");
      expect(m.advice).toBe(0);
      expect(m.card).toBe(0);
      expect(m.cardX).toBeLessThanOrEqual(1);
      expect(m.page).toBe(0);
      expect(m.ovx).toBe(0);
      if (cell.state !== "reminder") {
        expect(m.title!.visible).toBe(true);
        expect(m.title!.fs).toBeCloseTo(m.full, 1);
        expect(m.tryAgain!.visible).toBe(true);
        expect(m.tryAgain!.fs).toBeCloseTo(m.full, 1);
        expect(m.tryAgain!.h).toBeGreaterThanOrEqual(44);
        // One line: less than two line heights tall (with its 4px padding and edges).
        expect(m.tryAgain!.h).toBeLessThan(2 * m.tryAgain!.lh);
      } else {
        // The reminder stays whole at full size: its line and "I said it" (never under 44px).
        expect(m.reminderLine!.visible).toBe(true);
        expect(m.reminderLine!.fs).toBeCloseTo(m.full, 1);
        expect(m.saidIt!.visible).toBe(true);
        expect(m.saidIt!.fs).toBeCloseTo(m.full, 1);
        expect(m.saidIt!.h).toBeGreaterThanOrEqual(44);
        await expect(page.getByTestId("recording-reminder")).toContainText("I said it");
        expect(m.newest!.fs).toBeCloseTo(m.full, 1);
      }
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

// Guard cells: outside slice 65's scope every box below the top bar is the same as on PR 176's
// merge (1bc6e1a), within 1px. The baseline file was written from 1bc6e1a's CSS with
// MCH_71_WRITE_GUARD=1. The top bar is left out: its call timer and listening wave move.
// Step 2 at three sizes (the plan), plus the reminder at 175-200% just outside the scope's
// width (360x640) and height (320x568).
const GUARD_FILE = path.join(__dirname, "71-problem-fit-320.guard.json");
const GUARDS: Array<{ w: number; h: number; step: number; state: State }> = [];
for (const [w, h] of [
  [360, 640],
  [390, 844],
  [320, 568],
] as const)
  for (const state of ["c", "d", "reminder"] as const) GUARDS.push({ w, h, step: 2, state });
// Designer ruling 16:35Z on PR 183 brings 320x568 at 175-200% into the Notes-shrink scope
// (up to 359px wide and 600px tall), so the 320x568 reminder cells at steps 3-4 are no longer
// "unchanged" guard cells; 360x640 (taller than 600px) stays a guard.
for (const [w, h] of [[360, 640]] as const)
  for (const step of [3, 4]) GUARDS.push({ w, h, step, state: "reminder" });
const writing = process.env.MCH_71_WRITE_GUARD === "1";
const baseline: Record<string, string[]> = !writing && fs.existsSync(GUARD_FILE) ? JSON.parse(fs.readFileSync(GUARD_FILE, "utf8")) : {};

for (const g of GUARDS)
  for (const contrast of ["normal", "high"] as const) {
    const id = `${g.w}x${g.h}-s${g.step}-${contrast}-${g.state}`;
    test(`guard unchanged from 1bc6e1a: ${id}`, async ({ page }) => {
      await open(page, g.w, g.h, g.step, contrast, g.state);
      const boxes = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("main.page *")]
          .filter((e) => {
            // The floating bar's live waveform animates; its rects are not layout boxes.
            if (e.closest(".listen-wave")) return false;
            const r = e.getBoundingClientRect();
            return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== "hidden";
          })
          .map((e) => {
            const r = e.getBoundingClientRect();
            const cls = typeof e.className === "string" ? e.className : "";
            return `${e.tagName}.${cls}@${r.x.toFixed(1)},${r.y.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)}`;
          }),
      );
      if (writing) {
        // One file per cell while writing, merged afterwards (tests never share a file).
        fs.writeFileSync(`${GUARD_FILE}.${id}.part`, JSON.stringify(boxes) + "\n");
        return;
      }
      const base = baseline[id];
      expect(base, `baseline for ${id}`).toBeTruthy();
      const split = (s: string) => {
        const [key, nums] = s.split("@");
        return { key, n: nums.split(",").map(Number) };
      };
      expect(boxes.map((b) => split(b).key)).toEqual(base.map((b) => split(b).key));
      const off = boxes
        .map((b, i) => ({ now: b, was: base[i], d: Math.max(...split(b).n.map((v, k) => Math.abs(v - split(base[i]).n[k]))) }))
        .filter((x) => x.d > 1);
      expect(off).toEqual([]);
    });
  }

// Slice 65 (issue 164, designer ruling 15:46Z; review of PR 213): the Notes-to-tabs shrink is
// scoped to the smallest phones (under 360px wide AND under 520px tall). On the wide
// side-by-side landscape it never applies, and on the small phone the Notes come back on
// "I said it".
test("320x500 at 200%: I said it brings the Notes back with both notes", async ({ page }) => {
  await open(page, 320, 500, 4, "normal", "reminder");
  await expect(page.getByTestId("note-scroll")).toBeHidden();
  await page.getByRole("button", { name: "I said it" }).click();
  await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
  await expect(page.getByTestId("note-scroll")).toBeVisible();
  await expect(page.getByTestId("note")).toHaveCount(2);
});

test("1366x480 at 200% with the reminder up: the Notes column stays visible", async ({ page }) => {
  await open(page, 1366, 480, 4, "normal", "reminder");
  await expect(page.getByTestId("recording-reminder")).toBeVisible();
  await expect(page.getByTestId("note-scroll")).toBeVisible();
  await expect(page.getByTestId("note")).toHaveCount(2);
});
