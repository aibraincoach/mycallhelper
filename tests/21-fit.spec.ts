import { expect, test } from "@playwright/test";
import { CAREFUL_DROPS, chooseDrops, PHONE_STOP_DROPS, STOP_DROPS, stepsFor } from "../lib/listening/fit";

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

const phoneStop: Model = {
  box: 0,
  lines: { stopWord: 120, stopLine: 80, hangUp: 60, helper: 70, hearing: 40, codes: 50, email: 28 },
  never: ["stopWord", "stopLine", "hangUp", "helper"],
  stepFrees: { "drop-hearing": 40, "drop-codes": 50, "drop-email": 28, "cap-stop-word": 30 },
};

test("calm has no steps; STOP drops only on phones; Be careful's step 4 is phones only", () => {
  expect(stepsFor("ok", true)).toEqual([]);
  expect(stepsFor("stop", false).map((s) => s.cls)).toEqual(["drop-email"]);
  expect(stepsFor("stop", true).map((s) => s.cls)).toEqual(["drop-hearing", "drop-codes", "drop-email", "cap-stop-word"]);
  expect(stepsFor("careful", false).map((s) => s.cls)).toEqual(["drop-reason", "drop-careful-line", "short-todo"]);
  expect(stepsFor("careful", true).map((s) => s.cls)).toEqual(["drop-reason", "drop-careful-line", "short-todo", "drop-hearing"]);
});

test("a block that fits drops nothing", () => {
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 1000 }))).toEqual({ applied: [], fits: true });
});

test("steps apply in order, only until the block fits", () => {
  // 448 tall; 380 box: hearing + codes (90 freed) is enough.
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 380 }))).toEqual({
    applied: ["drop-hearing", "drop-codes"],
    fits: true,
  });
  // 330 box: hearing + codes + email (118 freed).
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 330 }))).toEqual({
    applied: ["drop-hearing", "drop-codes", "drop-email"],
    fits: true,
  });
  // 300 box: all four phone STOP steps.
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 300 })).applied).toEqual([
    "drop-hearing",
    "drop-codes",
    "drop-email",
    "cap-stop-word",
  ]);
});

test("STOP on larger surfaces may drop only the email status line", () => {
  const laptopStop: Model = {
    box: 0,
    lines: { stopWord: 120, stopLine: 80, hangUp: 60, helper: 70, email: 28 },
    never: ["stopWord", "stopLine", "hangUp", "helper"],
    stepFrees: { "drop-email": 28 },
  };
  expect(chooseDrops(stepsFor("stop", false), fitsWith({ ...laptopStop, box: 400 }))).toEqual({ applied: [], fits: true });
  expect(chooseDrops(stepsFor("stop", false), fitsWith({ ...laptopStop, box: 330 }))).toEqual({ applied: ["drop-email"], fits: true });
});

test("still too tall after the last step: reports it, never goes past the listed steps", () => {
  const r = chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 200 }));
  expect(r.fits).toBe(false);
  expect(r.applied).toEqual(PHONE_STOP_DROPS.map((s) => s.cls));
  // No step ever names a never-dropped line.
  for (const s of [...STOP_DROPS, ...CAREFUL_DROPS]) expect(s.cls).not.toMatch(/stop-line|hang|helper|careful-title|todo-long$/);
});

test("live re-fit: after a resize to a taller box, the engine starts from no drops again", () => {
  const steps = stepsFor("careful", true);
  const m: Model = {
    box: 250,
    lines: { title: 80, todo: 60, reason: 90, careful: 50, hearing: 40 },
    never: ["title", "todo"],
    stepFrees: { "drop-reason": 90, "drop-careful-line": 50, "short-todo": 20, "drop-hearing": 40 },
  };
  expect(chooseDrops(steps, fitsWith(m)).applied).toEqual(["drop-reason"]);
  expect(chooseDrops(steps, fitsWith({ ...m, box: 400 })).applied).toEqual([]);
  expect(chooseDrops(steps, fitsWith({ ...m, box: 160 })).applied).toEqual(["drop-reason", "drop-careful-line", "short-todo"]);
  expect(chooseDrops(steps, fitsWith({ ...m, box: 150 })).applied).toEqual(["drop-reason", "drop-careful-line", "short-todo", "drop-hearing"]);
});
