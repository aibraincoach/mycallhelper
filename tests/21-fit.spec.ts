import { expect, test } from "@playwright/test";
import { CAREFUL_DROPS, chooseDrops, PHONE_STOP_DROPS, STOP_DROPS, WIDE_STOP_DROPS, stepsFor } from "../lib/listening/fit";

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
  lines: { stopWord: 120, stopLine: 80, hangUp: 60, helper: 70, notesSaved: 24, hearing: 40, codes: 50, email: 28 },
  never: ["stopWord", "stopLine", "hangUp", "helper"],
  stepFrees: { "drop-notes-saved": 24, "drop-hearing": 40, "drop-codes": 50, "drop-email": 28, "cap-stop-word": 30 },
};

test("drop orders per state and surface (slice 26: wide STOP and calm; phone STOP drops the notes-saved line first)", () => {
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
  // Slice 26 review: every STOP order ends with the smaller call line, then the number alone.
  expect(stepsFor("stop", "stacked").map((s) => s.cls)).toEqual(["drop-email", "drop-why", "small-call", "call-first-name"]);
  expect(stepsFor("stop", "wide").map((s) => s.cls)).toEqual([
    "drop-hearing",
    "drop-email",
    "drop-why",
    "drop-codes",
    "cap-stop-word",
    "small-call",
    "call-first-name",
  ]);
  expect(stepsFor("stop", "phone").map((s) => s.cls)).toEqual([
    "drop-notes-saved",
    "drop-hearing",
    // Slice 63 (issue 119; PM ruling for PR 159, spacing first): on phones 360px wide or less
    // (the Node model counts as one), the tighter spacing comes before any STOP line goes,
    // then the short wordings from 150% after the call-line steps, then "False alarm".
    "tight-stop",
    "drop-email",
    "drop-why",
    "drop-codes",
    "cap-stop-word",
    "small-call",
    "call-first-name",
    "short-stop-wording",
    "short-false-alarm",
  ]);
  expect(stepsFor("careful", "wide").map((s) => s.cls)).toEqual(["drop-reason", "drop-careful-line", "short-todo"]);
  expect(stepsFor("careful", "stacked").map((s) => s.cls)).toEqual(["drop-reason", "drop-careful-line", "short-todo"]);
  expect(stepsFor("careful", "phone").map((s) => s.cls)).toEqual(["drop-reason", "drop-careful-line", "short-todo", "drop-hearing"]);
});

test("a block that fits drops nothing", () => {
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 1000 }))).toEqual({ applied: [], fits: true });
});

test("steps apply in order, only until the block fits", () => {
  // 472 tall; 450 box: the notes-saved line alone (24 freed) is enough (slice 26, #114).
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 450 }))).toEqual({
    applied: ["drop-notes-saved"],
    fits: true,
  });
  // 370 box: notes-saved + hearing + email + codes (142 freed; the first three free only 92 of the 102 needed).
  // Slice 63 (issue 119; PM ruling for PR 159): the tighter spacing is tried before any STOP
  // line; it frees nothing in this model.
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 370 }))).toEqual({
    applied: ["drop-notes-saved", "drop-hearing", "tight-stop", "drop-email", "drop-why", "drop-codes"],
    fits: true,
  });
  // 400 box: notes-saved + hearing + email (92 freed) is enough; the codes line stays.
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 400 }))).toEqual({
    applied: ["drop-notes-saved", "drop-hearing", "tight-stop", "drop-email"],
    fits: true,
  });
  // 300 box: all five phone STOP steps (and the tighter spacing before the STOP lines).
  expect(chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 300 })).applied).toEqual([
    "drop-notes-saved",
    "drop-hearing",
    "tight-stop",
    "drop-email",
    "drop-why",
    "drop-codes",
    "cap-stop-word",
  ]);
});

test("slice 26: wide STOP drops hearing, email, Why, codes, then the smaller STOP word, only until it fits", () => {
  const wideStop: Model = {
    box: 0,
    lines: { stopWord: 120, stopLine: 80, hangUp: 60, helper: 70, hearing: 30, email: 28, why: 60, codes: 40 },
    never: ["stopWord", "stopLine", "hangUp", "helper"],
    stepFrees: { "drop-hearing": 30, "drop-email": 28, "drop-why": 60, "drop-codes": 40, "cap-stop-word": 30 },
  };
  expect(chooseDrops(WIDE_STOP_DROPS, fitsWith({ ...wideStop, box: 488 })).applied).toEqual([]);
  expect(chooseDrops(WIDE_STOP_DROPS, fitsWith({ ...wideStop, box: 430 })).applied).toEqual(["drop-hearing", "drop-email"]);
  expect(chooseDrops(WIDE_STOP_DROPS, fitsWith({ ...wideStop, box: 300 })).applied).toEqual(["drop-hearing", "drop-email", "drop-why", "drop-codes", "cap-stop-word"]);
});

test("slice 26 review: a long helper name shrinks the call line, then keeps only the first word of the name", () => {
  const longName: Model = {
    box: 0,
    lines: { stopWord: 120, stopLine: 80, hangUp: 60, helper: 160, email: 28 },
    never: ["stopWord", "stopLine", "hangUp", "helper"],
    stepFrees: { "drop-email": 28, "small-call": 50, "call-first-name": 60 },
  };
  expect(chooseDrops(stepsFor("stop", "stacked"), fitsWith({ ...longName, box: 400 })).applied).toEqual(["drop-email", "drop-why", "small-call"]);
  expect(chooseDrops(stepsFor("stop", "stacked"), fitsWith({ ...longName, box: 340 }))).toEqual({
    applied: ["drop-email", "drop-why", "small-call", "call-first-name"],
    fits: true,
  });
});

test("STOP on a stacked tablet (iPad portrait) may drop only the email status line", () => {
  const laptopStop: Model = {
    box: 0,
    lines: { stopWord: 120, stopLine: 80, hangUp: 60, helper: 70, email: 28 },
    never: ["stopWord", "stopLine", "hangUp", "helper"],
    stepFrees: { "drop-email": 28 },
  };
  expect(chooseDrops(stepsFor("stop", "stacked"), fitsWith({ ...laptopStop, box: 400 }))).toEqual({ applied: [], fits: true });
  expect(chooseDrops(stepsFor("stop", "stacked"), fitsWith({ ...laptopStop, box: 330 }))).toEqual({ applied: ["drop-email"], fits: true });
});

test("still too tall after the last step: reports it, never goes past the listed steps", () => {
  const r = chooseDrops(PHONE_STOP_DROPS, fitsWith({ ...phoneStop, box: 200 }));
  expect(r.fits).toBe(false);
  expect(r.applied).toEqual(PHONE_STOP_DROPS.map((s) => s.cls));
  // No step ever names a never-dropped line.
  for (const s of [...STOP_DROPS, ...WIDE_STOP_DROPS, ...CAREFUL_DROPS]) expect(s.cls).not.toMatch(/stop-line|hang|helper|careful-title|todo-long$/);
});

test("live re-fit: after a resize to a taller box, the engine starts from no drops again", () => {
  const steps = stepsFor("careful", "phone");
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
