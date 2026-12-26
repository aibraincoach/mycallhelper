import path from "node:path";
import fs from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { seedSettings } from "./helpers";
import { QUIET_CARD } from "../lib/listening/hearing";
import { openScripted, routeChecks, sampleReply, SAMPLE_LINES, SAMPLE_NOTES, SARAH, say, type ReplyFor } from "./listening-script";

// Large-print look, Listening (design/sharp/SPEC.md): captures of calm, "Say this", Be careful,
// STOP and the calm problem card at 390x844 and 360x700, 100% and 200%, normal and high contrast.
// SHARP_LABEL=before (run on the shared base) writes the "before" set; the default is "after",
// which also checks the SPEC values and the fit. SHARP_OUT overrides the folder.
const LABEL = process.env.SHARP_LABEL ?? "after";
const OUT = process.env.SHARP_OUT ?? path.join(__dirname, "..", "proof", "sharp-listening", LABEL);
const AFTER = LABEL === "after";

const SIZES = [
  { name: "390x844", width: 390, height: 844 },
  { name: "360x700", width: 360, height: 700 },
] as const;
const STEPS = [
  { pct: 100, textStep: 0 },
  { pct: 200, textStep: 4 },
] as const;
const CONTRASTS = ["normal", "high"] as const;

// Calm with three notes, so the newest-note bar shows against older notes.
const reply: ReplyFor = (text) => {
  const r = sampleReply(text);
  return r.level === "ok" ? { level: "ok", notes: SAMPLE_NOTES.slice(0, 3) } : r;
};

type State = { name: string; run(page: Page): Promise<void> };
const CALM_LINES = [SAMPLE_LINES[0], SAMPLE_LINES[2]];
const STATES: State[] = [
  {
    name: "say-this",
    async run(page) {
      for (const l of CALM_LINES) await say(page, l);
      await expect(page.getByTestId("recording-reminder")).toBeVisible();
    },
  },
  {
    name: "calm",
    async run(page) {
      for (const l of CALM_LINES) await say(page, l);
      await page.getByRole("button", { name: "I said it" }).click();
      await expect(page.getByTestId("tip-card")).toBeVisible();
    },
  },
  {
    // Slice 57 (designer ruling on PR 176): calm while quiet shows the neutral "can't hear" card.
    name: "calm-quiet",
    async run(page) {
      for (const l of CALM_LINES) await say(page, l);
      await page.getByRole("button", { name: "I said it" }).click();
      await expect(page.getByTestId("tip-card")).toBeVisible();
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("quiet"));
      await expect(page.getByTestId("status-quiet")).toBeVisible();
    },
  },
  {
    name: "careful",
    async run(page) {
      for (const l of SAMPLE_LINES.slice(0, 2)) await say(page, l);
      await expect(page.getByTestId("status-careful")).toBeVisible({ timeout: 10_000 });
    },
  },
  {
    name: "stop",
    async run(page) {
      for (const l of SAMPLE_LINES) await say(page, l);
      await expect(page.getByTestId("status-stop")).toBeVisible({ timeout: 10_000 });
    },
  },
  {
    name: "problem",
    async run(page) {
      for (const l of CALM_LINES) await say(page, l);
      await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
      await expect(page.getByTestId("problem-d")).toBeVisible();
    },
  },
];

// The V4 look replaced this file's; these three follow the designer's ruling on issue 16 (issue 466).
const REMINDER_STATES = ["say-this", "calm", "calm-quiet"];

async function checkReminderState(page: Page, name: string, id: string, high: boolean) {
  const card = page.getByTestId(name === "say-this" ? "recording-reminder" : name === "calm" ? "tip-card" : "status-quiet");
  for (const other of ["recording-reminder", "tip-card", "status-quiet"].filter((t) => t !== (name === "say-this" ? "recording-reminder" : name === "calm" ? "tip-card" : "status-quiet")))
    await expect(page.getByTestId(other), `${id}: one card at a time`).toHaveCount(0);
  const m = await card.evaluate((el) => {
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let end = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (!n.textContent?.trim()) continue;
      range.selectNodeContents(n);
      for (const box of range.getClientRects()) if (box.width > 2) end = Math.max(end, box.bottom);
    }
    const probe = (v: string) => {
      const p = document.createElement("span");
      p.style.color = `var(${v})`;
      document.body.append(p);
      const c = getComputedStyle(p).color;
      p.remove();
      return c;
    };
    const cs = getComputedStyle(el);
    const bar = document.querySelector('[data-testid="listen-bar"]')?.getBoundingClientRect().top ?? window.innerHeight;
    return {
      hidden: end - Math.min(bar, window.innerHeight),
      pill: !!document.querySelector('[data-testid="more-below"][data-shown="true"]:not([data-kind="notes"])'),
      sideways: document.documentElement.scrollWidth - window.innerWidth,
      bg: cs.backgroundColor,
      color: cs.color,
      edge: cs.borderTopColor,
      edgeWidth: parseFloat(cs.borderTopWidth),
      marks: el.querySelectorAll("svg").length,
      white: probe("--color-surface"),
      control: probe("--color-control-border"),
      warnings: ["--color-careful-bg", "--color-careful-text", "--color-ok-strong", "--color-ok", "--color-ok-strong-text"].map(probe),
    };
  });
  // Every word shows above the bar, or "More below" does.
  if (m.hidden > 1) expect(m.pill, `${id}: ${Math.round(m.hidden)}px of words hidden without More below`).toBe(true);
  expect(m.sideways, `${id} is not clipped sideways`).toBeLessThanOrEqual(0);
  if (name === "say-this") {
    expect({ bg: m.bg, edge: m.edge }).toEqual({ bg: m.white, edge: m.control });
    expect(m.edgeWidth).toBeGreaterThanOrEqual(high ? 3 : 1);
    await expect(card).toContainText("Just so you know, this call is being recorded.");
    await expect(page.getByTestId("said-it")).toBeEnabled();
  }
  if (name === "calm") await expect(card).toContainText("Hang up if they ask for a code");
  if (name === "calm-quiet") {
    await expect(card.locator("h2")).toHaveText(QUIET_CARD.title);
    // Every sentence shows at every text size (issue 444).
    await expect(card.locator(".status-quiet-fix")).toBeVisible();
    await expect(card.locator(".status-quiet-fix")).toHaveText(QUIET_CARD.fix);
    await expect(card.locator(".status-quiet-why")).toBeVisible();
    await expect(card.locator(".status-quiet-why")).toHaveText(QUIET_CARD.why);
    expect(m.marks).toBe(0);
    expect(m.bg).toBe(m.white);
    for (const c of m.warnings) expect([m.bg, m.color, m.edge], "no amber or green").not.toContain(c);
    // Sound returns: straight back to the calm card, not to the reminder.
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { hearing(s: string): void } }).__myCallHelperScript.hearing("hearing"));
    await expect(page.getByTestId("status-quiet")).toHaveCount(0);
    await expect(page.getByTestId("tip-card")).toBeVisible();
    await expect(page.getByTestId("recording-reminder")).toHaveCount(0);
  }
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-testid="listening"]')?.dataset.fits !== undefined);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(250);
}

for (const size of SIZES)
  for (const step of STEPS)
    for (const contrast of CONTRASTS)
      for (const state of STATES) {
        const id = `${state.name}-${size.name}-${step.pct}-${contrast}`;
        test(`sharp listening ${LABEL} ${id}`, async ({ page }) => {
          fs.mkdirSync(OUT, { recursive: true });
          await page.setViewportSize({ width: size.width, height: size.height });
          await seedSettings(page, { textStep: step.textStep, contrast });
          await routeChecks(page, reply);
          // These start with "Say this first" up; the others start from the calm card (issue 466).
          await openScripted(page, { helper: SARAH, reminder: REMINDER_STATES.includes(state.name) });
          await state.run(page);
          await settle(page);
          // Slice 57 captures go in their own folder for the designer.
          const shotDir = state.name === "calm-quiet" ? path.join(path.dirname(OUT), "quiet") : OUT;
          fs.mkdirSync(shotDir, { recursive: true });
          await page.screenshot({ path: path.join(shotDir, `${id}.png`) });
          const m = await page.evaluate(() => {
            const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
            const cs = (sel: string) => {
              const el = document.querySelector<HTMLElement>(sel);
              return el && el.getBoundingClientRect().height > 0 ? getComputedStyle(el) : null;
            };
            const probe = (v: string) => {
              const p = document.createElement("span");
              p.style.color = `var(${v})`;
              document.body.append(p);
              const c = getComputedStyle(p).color;
              p.remove();
              return c;
            };
            const notes = [...document.querySelectorAll<HTMLElement>('[data-testid="note"]')].filter((n) => n.getBoundingClientRect().height > 0);
            const newest = notes.length ? getComputedStyle(notes[notes.length - 1]) : null;
            const older = notes.length > 1 ? getComputedStyle(notes[0]) : null;
            const pill = cs('[data-testid="listening-pill"]');
            const tabActive = cs(".tab-pill-active");
            const tabOther = cs(".tab-pill:not(.tab-pill-active)");
            return {
              drops: root.dataset.drops ?? "",
              fits: root.dataset.fits ?? "",
              scroll: { sh: root.scrollHeight, ch: root.clientHeight, sw: root.scrollWidth, cw: root.clientWidth },
              ink: probe("--color-text"),
              surface: probe("--color-surface"),
              onBrand: probe("--color-on-brand"),
              older: probe("--color-note-older"),
              okStrong: probe("--color-ok-strong"),
              newest: newest && { color: newest.color, weight: newest.fontWeight, bar: `${newest.borderLeftWidth} ${newest.borderLeftColor}`, pad: newest.paddingLeft },
              olderNote: older && { color: older.color, weight: older.fontWeight, pad: older.paddingLeft, barW: older.borderLeftWidth },
              pill: pill && { bg: pill.backgroundColor, color: pill.color, border: `${pill.borderTopWidth} ${pill.borderTopColor}`, problem: document.querySelector<HTMLElement>('[data-testid="listening-pill"]')!.dataset.problem ?? "" },
              tabActive: tabActive && { bg: tabActive.backgroundColor, color: tabActive.color },
              tabOther: tabOther && { bg: tabOther.backgroundColor, color: tabOther.color, border: `${tabOther.borderTopWidth} ${tabOther.borderTopColor}` },
            };
          });
          fs.writeFileSync(path.join(shotDir, `${id}.json`), JSON.stringify(m, null, 1));
          if (!AFTER) return;
          if (REMINDER_STATES.includes(state.name)) return checkReminderState(page, state.name, id, contrast === "high");

          // The fit: every screen still fits at every text step (report the cell, never shrink).
          expect(m.fits, `${id} fits after its drop steps (${m.drops})`).toBe("true");
          expect(m.scroll.sh, `${id} is not clipped vertically`).toBeLessThanOrEqual(m.scroll.ch + 1);
          expect(m.scroll.sw, `${id} is not clipped sideways`).toBeLessThanOrEqual(m.scroll.cw + 1);

          // SPEC values.
          const rule = contrast === "high" ? "3px" : "2px";
          if (m.newest) {
            expect(m.newest.color).toBe(m.ink);
            expect(m.newest.weight).toBe("700");
            expect(m.newest.bar).toBe(`6px ${m.ink}`);
            expect(m.newest.pad).toBe("12px");
          }
          if (m.olderNote && state.name !== "careful") {
            expect(m.olderNote.color).toBe(m.older);
            expect(m.olderNote.weight).toBe("400");
            expect(m.olderNote.pad).toBe("12px");
            expect(m.olderNote.barW).toBe("6px");
          }
          if (m.pill) {
            // The problem pill is PR 177's; its large-print look is keyed on its data-problem.
            if (m.pill.problem) expect({ bg: m.pill.bg, color: m.pill.color, border: m.pill.border }).toEqual({ bg: m.surface, color: m.ink, border: `${rule} ${m.ink}` });
            else expect(m.pill.color).toBe(m.onBrand);
          }
          if (m.tabActive) expect(m.tabActive).toEqual({ bg: m.ink, color: m.onBrand });
          if (m.tabOther) expect(m.tabOther).toEqual({ bg: m.surface, color: m.ink, border: `${rule} ${m.ink}` });

          // Design review F7: inside the STOP panel the focus ring stays white.
          if (state.name === "stop") {
            for (const testId of ["i-hung-up", "false-alarm"]) {
              const b = page.getByTestId(testId);
              if (!(await b.isVisible())) continue;
              const ring = await b.evaluate((el) => {
                (el as HTMLElement & { focus(o?: { focusVisible?: boolean; preventScroll?: boolean }): void }).focus({ focusVisible: true, preventScroll: true });
                const cs = getComputedStyle(el);
                const r = { color: cs.outlineColor, style: cs.outlineStyle, width: cs.outlineWidth, visible: el.matches(":focus-visible") };
                (el as HTMLElement).blur();
                return r;
              });
              if (ring.visible) expect(ring, `${testId} ring on STOP red`).toEqual({ color: "rgb(255, 255, 255)", style: "solid", width: "3px", visible: true });
            }
          }
        });
      }


// Designer (PR 176): a listening problem during Be careful and during STOP. PR 177's pill shows it
// (no card, no strip); the warning keeps its place. Four captures, one in high contrast.
const PROBLEM_DURING = [
  { level: "careful", size: SIZES[0], step: STEPS[0], contrast: "normal" },
  { level: "careful", size: SIZES[1], step: STEPS[1], contrast: "normal" },
  { level: "stop", size: SIZES[0], step: STEPS[0], contrast: "normal" },
  { level: "stop", size: SIZES[1], step: STEPS[1], contrast: "high" },
] as const;

for (const c of PROBLEM_DURING) {
  const id = `${c.level}-problem-${c.size.name}-${c.step.pct}-${c.contrast}`;
  test(`sharp listening ${LABEL} ${id}`, async ({ page }) => {
    const dir = path.join(path.dirname(OUT), "problem-during-warning");
    fs.mkdirSync(dir, { recursive: true });
    await page.setViewportSize({ width: c.size.width, height: c.size.height });
    await seedSettings(page, { textStep: c.step.textStep, contrast: c.contrast });
    await routeChecks(page, reply);
    await openScripted(page, { helper: SARAH });
    const lines = c.level === "careful" ? SAMPLE_LINES.slice(0, 2) : SAMPLE_LINES;
    for (const l of lines) await say(page, l);
    await expect(page.getByTestId(c.level === "careful" ? "status-careful" : "status-stop")).toBeVisible({ timeout: 10_000 });
    await page.evaluate(() => (window as unknown as { __myCallHelperScript: { problem(k: "c" | "d"): void } }).__myCallHelperScript.problem("d"));
    await expect(page.getByTestId("listening-pill")).toHaveAttribute("data-problem", /.+/);
    await settle(page);
    await page.screenshot({ path: path.join(dir, `${id}.png`) });
    const fit = await page.evaluate(() => {
      const root = document.querySelector<HTMLElement>('[data-testid="listening"]')!;
      return { drops: root.dataset.drops ?? "", fits: root.dataset.fits ?? "" };
    });
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(fit, null, 1));
    if (AFTER) expect(fit.fits, `${id} fits (${fit.drops})`).toBe("true");
  });
}
