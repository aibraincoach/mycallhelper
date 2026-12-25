import { expect, test } from "@playwright/test";
import { ALL_DROP_CLASSES, chooseDrops, stepsFor } from "../lib/listening/fit";

// Wave C: the runtime drop-order engine with fixed box sizes. Each line has a
// height; a step removes its line (or, for the caps, shrinks it). The block
// fits when the content height is at most the box height.

type Model = { box: number; lines: Record<string, number>; never: string[]; stepFrees: Record<string, number> };

function fitsWith(m: Model) {
  return (applied: string[]) => {
    const total = Object.values(m.lines).reduce((a, b) => a + b, 0) - applied.reduce((a, c) => a + (m.stepFrees[c] ?? 0), 0);
    return total <= m.box;
  };
}

// The quiet card's order on a phone, as an example of a list of steps.
const steps = stepsFor("ok", "phone", false, false, true);
const quiet: Model = {
  box: 0,
  lines: { title: 80, card: 90, notes: 120, text: 60 },
  never: ["title"],
  stepFrees: { "drop-reference": 90, "drop-notes": 120, "short-quiet": 30, "drop-quiet-text": 30 },
};

test("drop orders per state and surface; a warning has none (issue 413)", () => {
  // Slice 26 review: on a phone the one-sentence card goes rather than scroll inside itself.
  // Designer 01:55Z: the calm second line goes before the card on phones too.
  // Slice 62 (issue 160, S2): the hearing line goes last in calm (CSS scopes it to under 360px at 175%+).
  expect(stepsFor("ok", "phone").map((s) => s.cls)).toEqual(["drop-calm-line", "drop-reference", "drop-hearing-calm"]);
  expect(stepsFor("ok", "phone", true).map((s) => s.cls)).toEqual(["drop-hearing", "drop-calm-line", "drop-reference", "short-reminder"]);
  expect(stepsFor("ok", "stacked", true)).toEqual([]);
  expect(stepsFor("ok", "wide", true).map((s) => s.cls)).toEqual(["short-reminder", "short-reference"]);
  expect(stepsFor("ok", "wide").map((s) => s.cls)).toEqual(["short-reference", "drop-calm-line"]);
  // Slice 57 (PM ruling on PR 176): the quiet card. The second sentence goes after the card and Notes.
  expect(stepsFor("ok", "phone", false, false, true).map((s) => s.cls)).toEqual(["drop-reference", "drop-notes", "short-quiet", "drop-quiet-text"]);
  expect(stepsFor("ok", "wide", false, false, true).map((s) => s.cls)).toEqual(["short-reference", "drop-reference", "short-quiet", "drop-quiet-text"]);
  // Issue 413: Be careful and STOP never give up a word, on any surface.
  for (const level of ["careful", "stop"] as const) for (const surface of ["phone", "stacked", "wide"] as const) expect(stepsFor(level, surface)).toEqual([]);
  for (const cls of ALL_DROP_CLASSES) expect(cls).not.toMatch(/todo|reason|email|why|codes|stop|alarm|call/);
});

test("a block that fits drops nothing", () => {
  expect(chooseDrops(steps, fitsWith({ ...quiet, box: 350 }))).toEqual({ applied: [], fits: true });
});

test("steps apply in order, only until the block fits; a taller box starts from none again", () => {
  expect(chooseDrops(steps, fitsWith({ ...quiet, box: 260 }))).toEqual({ applied: ["drop-reference"], fits: true });
  expect(chooseDrops(steps, fitsWith({ ...quiet, box: 140 }))).toEqual({ applied: ["drop-reference", "drop-notes"], fits: true });
  expect(chooseDrops(steps, fitsWith({ ...quiet, box: 350 }))).toEqual({ applied: [], fits: true });
});

test("still too tall after the last step: reports it, never goes past the listed steps", () => {
  expect(chooseDrops(steps, fitsWith({ ...quiet, box: 50 }))).toEqual({ applied: steps.map((s) => s.cls), fits: false });
});
