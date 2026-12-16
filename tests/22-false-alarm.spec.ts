import { expect, test } from "@playwright/test";
import { applyReply, falseAlarm, FALSE_ALARM_NOTE, INITIAL_LEVEL_STATE, shownNotes, type CheckReply } from "../lib/listening/level";

// Wave C, PM decision C (02:37Z): after "This is a false alarm", a raised
// level counts only if one of its reason quotes is found in text spoken after
// the press. Pure, no browser.

const BEFORE = "Hi, this is Kevin from Public Mobile billing. Your account will be cut off today. Read me the code we just texted you.";
const reply = (seq: number, level: CheckReply["level"], quotes: string[], notes = ["a", "b"]): CheckReply => ({
  seq,
  level,
  notes,
  reasons: quotes.map((quote) => ({ quote, why: "w" })),
  highlight: level === "ok" ? null : 0,
});

function dismissedState() {
  let s = applyReply(INITIAL_LEVEL_STATE, reply(1, "stop", ["Read me the code we just texted you"]), BEFORE);
  expect(s.level).toBe("stop");
  s = falseAlarm(s, BEFORE.length);
  expect(s.level).toBe("ok");
  return s;
}

test("after the press, the old quote alone stays calm (STOP and Be careful both ignored)", () => {
  let s = dismissedState();
  const text = `${BEFORE} Okay, so how is your day going?`;
  s = applyReply(s, reply(2, "stop", ["Read me the code we just texted you"], ["a", "b", "c"]), text);
  expect(s.level).toBe("ok");
  s = applyReply(s, reply(3, "careful", ["Your account will be cut off today"], ["a", "b", "c"]), text);
  expect(s.level).toBe("ok");
  // The reply's notes still apply: only its level was ignored.
  expect(s.notes).toEqual(["a", "b", "c"]);
});

test("a new high-risk quote after the press raises STOP", () => {
  let s = dismissedState();
  const text = `${BEFORE} Now I need you to install AnyDesk so I can fix it.`;
  s = applyReply(s, reply(2, "stop", ["Read me the code we just texted you", "install AnyDesk"]), text);
  expect(s.level).toBe("stop");
});

test("a quote straddling the press counts as old", () => {
  let s = dismissedState();
  // "texted you. Please hurry" starts before the press and ends after it.
  const text = `${BEFORE} Please hurry.`;
  s = applyReply(s, reply(2, "careful", ["texted you. Please hurry"]), text);
  expect(s.level).toBe("ok");
});

test("the false-alarm note stays where it happened, even when later replies replace the model's notes", () => {
  let s = applyReply(INITIAL_LEVEL_STATE, reply(1, "stop", ["Read me the code we just texted you"], ["n1", "n2"]), BEFORE);
  s = falseAlarm(s, BEFORE.length);
  s = applyReply(s, reply(2, "ok", [], ["n1", "n2", "n3"]), `${BEFORE} Okay.`);
  expect(shownNotes(s).map((n) => n.text)).toEqual(["n1", "n2", FALSE_ALARM_NOTE, "n3"]);
  expect(s.highest).toBe("stop"); // the saved verdict keeps the highest level reached
});

test("without a false alarm, nothing changes: a raise needs no fresh quote", () => {
  const s = applyReply(INITIAL_LEVEL_STATE, reply(1, "careful", ["Your account will be cut off today"]), BEFORE);
  expect(s.level).toBe("careful");
});
