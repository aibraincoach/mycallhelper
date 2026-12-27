import { expect, test } from "@playwright/test";
import { applyReply, callOutcome, cardReason, falseAlarm, INITIAL_LEVEL_STATE, shownNotes, type LevelState } from "../lib/listening/level";
import type { Reason } from "../lib/server/scam-check/contracts";

// Issue 477 (designer, Dec 26): one reason on the Be careful card; the others are tagged in the notes.
const T1 = "Hi, this is Kevin from Public Mobile billing. There's a problem with your account and it'll be cut off today.";
const T2 = `${T1} Because you're a loyal customer we can give you a fifty dollar credit.`;
const T3 = `${T2} And I am calling from Microsoft support too.`;
const fact = (id: string) => ({ id, sourceName: "x", sourceUrl: "https://example.com", checkedOn: "2026-12-25" });
const COMPANY: Reason = { quote: "this is Kevin from Public Mobile", why: "Its support is all online.", fact: fact("pm") } as Reason;
const CUT: Reason = { quote: "it'll be cut off today", why: "Real companies don't rush you like this." };
const CREDIT: Reason = { quote: "we can give you a fifty dollar credit", why: "Surprise money is often bait." };
const OTHER: Reason = { quote: "I am calling from Microsoft support", why: "Microsoft doesn't call you.", fact: fact("ms") } as Reason;
const N1 = ["Says he is Kevin from Public Mobile billing.", "Says there's a problem with your account.", "Says it will be cut off today."];
const N2 = [...N1, "Offers a fifty dollar credit."];
const say = (s: LevelState, seq: number, reasons: Reason[], notes: string[], highlight: number | null, text: string, level: "ok" | "careful" | "stop" = "careful") =>
  applyReply(s, { seq, level, reasons, notes, highlight }, text, 1000 * seq);
const lines = (s: LevelState) => shownNotes(s).map((n) => `${n.careful ? "!" : ""}${n.said ? `said:${n.text}` : n.text}`);

test("together: the checked fact is on the card, whatever the order; the other keeps its tagged note", () => {
  for (const reasons of [[COMPANY, CUT], [CUT, COMPANY]]) {
    const s = say(INITIAL_LEVEL_STATE, 1, reasons, N1, 2, T1);
    expect(cardReason(s)).toEqual(COMPANY);
    expect(lines(s)).toEqual([N1[0], N1[1], `!${N1[2]}`]);
  }
});

test("a later plain reason doesn't replace a checked fact: it is tagged in the notes, and so is the earlier one", () => {
  let s = say(INITIAL_LEVEL_STATE, 1, [COMPANY, CUT], N1, 2, T1);
  s = say(s, 2, [COMPANY, CUT, CREDIT], N2, 3, T2);
  expect(cardReason(s)).toEqual(COMPANY);
  expect(lines(s)).toEqual([N1[0], N1[1], `!${N1[2]}`, `!${N2[3]}`]);
});

test("a newer reason with its own checked fact replaces it; the first gets its own line at its place", () => {
  let s = say(INITIAL_LEVEL_STATE, 1, [COMPANY, CUT], N1, 2, T1);
  s = say(s, 2, [COMPANY, CUT, OTHER], [...N2, "Says he is from Microsoft."], 4, T3);
  expect(cardReason(s)).toEqual(OTHER);
  expect(lines(s)).toEqual([N1[0], N1[1], `!${N1[2]}`, `!said:${COMPANY.quote}`, N2[3], "!Says he is from Microsoft."]);
  expect(shownNotes(s)[3].said).toEqual({ reason: COMPANY, seen: 1000 });
});

test("no checked fact: the reason said last in the call shows, not the last one in the reply", () => {
  let s = say(INITIAL_LEVEL_STATE, 1, [CREDIT, CUT], N2, 3, T2);
  expect(cardReason(s)).toEqual(CREDIT);
  // The mark went to the newest; the other has no note, so it gets its own line.
  expect(lines(s)).toEqual([...N1, `!${N2[3]}`, `!said:${CUT.quote}`]);
  s = say(INITIAL_LEVEL_STATE, 1, [CUT], N1, 2, T1);
  s = say(s, 2, [CREDIT, CUT], N2, 3, T2);
  expect(cardReason(s)).toEqual(CREDIT);
  expect(lines(s)).toEqual([N1[0], N1[1], `!${N1[2]}`, `!${N2[3]}`]);
});

test("the same reason quoted a little differently is one reason, on the card, in the notes and saved", () => {
  let s = say(INITIAL_LEVEL_STATE, 1, [CUT], N1, 2, T1);
  const again: Reason = { quote: "There's a problem with your account and it'll be cut off today.", why: "They want you to hurry." };
  s = say(s, 2, [again], N1, 2, T1);
  expect(s.signs).toHaveLength(1);
  expect(cardReason(s)).toEqual(CUT); // the card doesn't change for nothing
  expect(lines(s)).toEqual([N1[0], N1[1], `!${N1[2]}`]);
  expect(callOutcome(s).reasons).toEqual([again]);
});

test("a note keeps its tag when the check rewords it; a reason whose note is gone gets its own line", () => {
  let s = say(INITIAL_LEVEL_STATE, 1, [CUT], N1, 2, T1);
  s = say(s, 2, [CUT, CREDIT], [N1[0], "Says your account will be cut off today.", N2[3]], 2, T2);
  expect(lines(s)).toEqual([N1[0], "!Says your account will be cut off today.", `!${N2[3]}`]);
  s = say(s, 3, [CREDIT], [N1[0], N2[3]], 1, T2);
  expect(lines(s)).toEqual([N1[0], `!${N2[3]}`, `!said:${CUT.quote}`]);
});

test("the saved call keeps every reason, five at most, checked facts first to stay", () => {
  let s = say(INITIAL_LEVEL_STATE, 1, [COMPANY, CUT], N1, 2, T1);
  s = say(s, 2, [CREDIT], N2, 3, T2);
  expect(callOutcome(s).reasons).toEqual([COMPANY, CREDIT, CUT]);
  expect(callOutcome(s).moreReasons).toBeUndefined();
  const plain = ["Hi", "a problem", "your account", "a loyal customer", "give you"].map((quote) => ({ quote, why: "w" }));
  s = say(s, 3, plain, N2, 3, T2);
  expect(callOutcome(s).reasons).toHaveLength(5);
  expect(callOutcome(s).reasons[0]).toEqual(COMPANY);
  // Designer (PR 484): the rest is counted, through a false alarm and a reload too.
  const all = new Set(s.signs.map((x) => x.id)).size;
  expect(callOutcome(s).moreReasons).toBe(all - 5);
  expect(callOutcome(falseAlarm(s, T2.length)).moreReasons).toBe(all - 5);
  expect(callOutcome({ ...INITIAL_LEVEL_STATE, level: "careful", highest: "careful", reasons: plain, uncounted: 2 }).moreReasons).toBe(2);
});

test("a false alarm clears the tags and lines; only words said after it count, and nothing comes back", () => {
  let s = say(INITIAL_LEVEL_STATE, 1, [CREDIT, CUT], N2, 3, T2);
  s = falseAlarm(s, T2.length);
  expect(lines(s).some((l) => l.startsWith("!"))).toBe(false);
  expect(callOutcome(s)).toEqual({ verdict: "careful", reasons: [CREDIT, CUT], falseAlarm: true, checked: true, checkedUpTo: T2.length });
  s = say(s, 2, [CREDIT, CUT], N2, 3, `${T2} Oh dear.`);
  expect(s.level).toBe("ok");
  expect(s.signs).toEqual([]);
  s = say(s, 3, [CREDIT, CUT, OTHER], [...N2, "Says he is from Microsoft."], 4, T3);
  expect(cardReason(s)).toEqual(OTHER);
  expect(s.signs).toHaveLength(1);
  expect(lines(s).filter((l) => l.startsWith("!"))).toEqual(["!Says he is from Microsoft."]);
});

test("STOP is untouched: its first reason, one tag, no extra lines", () => {
  let s = say(INITIAL_LEVEL_STATE, 1, [CREDIT, CUT], N2, 3, T2);
  s = say(s, 2, [CUT, CREDIT], N2, 2, T2, "stop");
  expect(s.reasons[0]).toEqual(CUT);
  expect(lines(s)).toEqual(N2);
});

test("the reason STOP shows stays first in the saved call, however many company facts came before it (issue 97)", () => {
  const text = "alpha bravo charlie delta echo foxtrot. Read me the code we texted you.";
  const facts = text.split(".")[0].split(" ").map((quote) => ({ quote, why: "w", fact: fact(quote) }) as Reason);
  const code: Reason = { quote: "Read me the code we texted you", why: "That code unlocks your account." };
  let s = say(INITIAL_LEVEL_STATE, 1, facts, ["Says many names."], 0, text.split(".")[0]);
  s = say(s, 2, [code, facts[5]], ["Says many names.", "Asks for a code."], 1, text, "stop");
  for (const state of [s, falseAlarm(s, text.length)]) {
    expect(callOutcome(state).reasons.map((r) => r.quote)).toEqual([code.quote, "foxtrot", "alpha", "bravo", "charlie"]);
    expect(callOutcome(state).moreReasons).toBe(2);
  }
  // A reload reads the saved list: STOP shows its first reason.
  const saved = callOutcome(s).reasons;
  expect(callOutcome({ ...INITIAL_LEVEL_STATE, level: "stop", highest: "stop", reasons: saved, uncounted: 2 })).toMatchObject({ reasons: saved, moreReasons: 2 });
  // On Be careful there is no such reason: the facts come first.
  expect(callOutcome(say(INITIAL_LEVEL_STATE, 1, [code, ...facts], ["n"], 0, text)).reasons.every((r) => r.fact)).toBe(true);
});
