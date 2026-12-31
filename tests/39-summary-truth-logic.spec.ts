import { messages } from "../lib/i18n";
import { summarySpeechText } from "../lib/call/read-aloud";
import { expect, test } from "@playwright/test";
import { applyReply, callOutcome, falseAlarm, INITIAL_LEVEL_STATE, type CheckReply } from "../lib/listening/level";
import { BANK_TODO, FALSE_ALARM_HEADING, shownVerdict, todoItems, verdictCopy } from "../lib/summary/display";
import { keptReasons, MAX_KEPT_REASONS, reasonsAfterSummary, type CallRecord } from "../lib/db";

// Slice 19 (#75, #78, #85): the pure rules behind the summary screen. No browser.

const TEXT = "Hi, this is Kevin. Read me the code we just texted you.";
const CODE = { quote: "Read me the code we just texted you", why: "That code unlocks your account." };
const reply = (seq: number, level: CheckReply["level"], reasons: Array<{ quote: string; why: string }>): CheckReply => ({
  seq, level, notes: ["n"], reasons, highlight: null,
});
const call = (over: Partial<CallRecord> = {}): CallRecord => ({
  id: "c", startTime: "2026-12-16T18:30:00.000Z", length: 60, title: "t", about: [], notes: [], fullText: TEXT,
  verdict: "stop", reasons: [CODE], todoStates: {}, falseAlarm: false, hungUp: false, ...over,
});

test("callOutcome: dismissed and calm at the end is a false alarm, keeping the signs heard before the press", () => {
  let s = applyReply(INITIAL_LEVEL_STATE, reply(1, "stop", [CODE]), TEXT);
  s = falseAlarm(s, TEXT.length);
  s = applyReply(s, reply(2, "ok", []), `${TEXT} Okay.`); // a later reply clears the reasons
  expect(s.reasons).toEqual([]);
  expect(callOutcome(s)).toEqual({ verdict: "stop", reasons: [CODE], falseAlarm: true, checked: true, checkedUpTo: `${TEXT} Okay.`.length });
});

test("callOutcome: dismissed then raised again by a fresh sign is not a false alarm", () => {
  const fresh = { quote: "install AnyDesk", why: "w" };
  let s = applyReply(INITIAL_LEVEL_STATE, reply(1, "stop", [CODE]), TEXT);
  s = falseAlarm(s, TEXT.length);
  const text = `${TEXT} Now install AnyDesk.`;
  s = applyReply(s, reply(2, "stop", [CODE, fresh]), text);
  expect(callOutcome(s)).toEqual({ verdict: "stop", reasons: [CODE, fresh], falseAlarm: false, checked: true, checkedUpTo: text.length });
});

test("callOutcome: never dismissed is unchanged", () => {
  const s = applyReply(INITIAL_LEVEL_STATE, reply(1, "careful", [CODE]), TEXT);
  expect(callOutcome(s)).toEqual({ verdict: "careful", reasons: [CODE], falseAlarm: false, checked: true, checkedUpTo: TEXT.length });
});

test("shownVerdict and verdictCopy: a false alarm is Be careful with the packet heading", () => {
  expect(shownVerdict(call({ falseAlarm: true }))).toBe("careful");
  expect(verdictCopy(call({ falseAlarm: true }))).toEqual({
    heading: FALSE_ALARM_HEADING,
    body: "Some things in this call were warning signs. See below.",
  });
  expect(shownVerdict(call())).toBe("stop");
  expect(verdictCopy(call()).heading).toBe("Scam warning");
});

test("todoItems: bank first on Scam warning only, no duplicate, at most three generated", () => {
  expect(todoItems(call())).toEqual([BANK_TODO]);
  expect(todoItems(call({ todoStates: { [BANK_TODO]: true, a: false, b: false, c: false, d: false } }))).toEqual([BANK_TODO, "a", "b", "c"]);
  expect(todoItems(call({ verdict: "careful", todoStates: { a: false } }))).toEqual(["a"]);
  expect(todoItems(call({ falseAlarm: true, todoStates: { a: false } }))).toEqual(["a"]);
  expect(todoItems(call({ verdict: "ok" }))).toEqual([]);
});

test("keptReasons: made-up quotes dropped; in-call reasons kept when none remain on a warning", () => {
  const fake = { quote: "Give me your password", why: "x" };
  expect(keptReasons(call(), [fake, CODE], "stop", "stop")).toEqual([CODE]);
  expect(keptReasons(call(), [fake], "stop", "stop")).toEqual([CODE]);
  expect(keptReasons(call(), [], "careful", "careful")).toEqual([CODE]);
  expect(keptReasons(call(), [], "ok", "ok")).toEqual([]);
});

// Slice 20 (#97): keptReasons(call, summaryReasons, inCallVerdict, summaryVerdict).
const LESSER = { quote: "Hi, this is Kevin", why: "Says he is from the company." };

test("keptReasons #97: in-call STOP, summary Be careful with a different real reason: in-call first, then the summary's", () => {
  expect(keptReasons(call(), [LESSER], "stop", "careful")).toEqual([CODE, LESSER]);
});

test("keptReasons #97: the same quote in both is listed once (in-call wording kept)", () => {
  const same = { quote: "read me the code we just texted you.", why: "Summary wording." };
  expect(keptReasons(call(), [same, LESSER], "stop", "careful")).toEqual([CODE, LESSER]);
});

test("keptReasons #97: in-call STOP, summary says ok: in-call reasons, plus no made-up ones", () => {
  expect(keptReasons(call(), [{ quote: "Never said", why: "x" }], "stop", "ok")).toEqual([CODE]);
});

// The saved call keeps every reason heard during the call, also when the summary agrees (designer, PR 484).
// Issues 78 and 97 ask that no warning loses its reason; nothing there lets the summary replace the call's.
test("keptReasons: summary higher or equal: the call's reasons stay, then the summary's own", () => {
  expect(keptReasons(call({ verdict: "careful" }), [LESSER], "careful", "stop")).toEqual([CODE, LESSER]);
  expect(keptReasons(call(), [LESSER], "stop", "stop")).toEqual([CODE, LESSER]);
});

test("reasonsAfterSummary: the same words quoted differently count once, and the rest is counted", () => {
  const longer = { quote: `${CODE.quote.slice(0, -1)}`, why: "Summary wording." };
  expect(reasonsAfterSummary(call(), [longer], "stop", "stop")).toEqual({ reasons: [CODE], more: 0 });
  const text = "one two three four five six seven eight";
  const all = text.split(" ").map((w) => ({ quote: w, why: w }));
  const kept = (n: number, moreReasons?: number) => reasonsAfterSummary(call({ fullText: text, reasons: all.slice(0, 5), moreReasons }), all.slice(0, n), "careful", "careful");
  expect(kept(5).more).toBe(0);
  expect(kept(6).more).toBe(1);
  expect(kept(8).more).toBe(3);
  expect(kept(5, 2).more).toBe(2);
  expect(kept(8).reasons.map((r) => r.quote)).toEqual(["one", "two", "three", "four", "five"]);
});

test("keptReasons #97: at most five, in-call first", () => {
  const text = "one two three four five six seven eight nine ten";
  const words = text.split(" ");
  const inCall = words.slice(0, 3).map((w) => ({ quote: w, why: `in-call ${w}` }));
  const summary = words.slice(3).map((w) => ({ quote: w, why: `summary ${w}` }));
  const got = keptReasons(call({ fullText: text, reasons: inCall }), summary, "stop", "careful");
  expect(got).toHaveLength(MAX_KEPT_REASONS);
  expect(got.map((r) => r.quote)).toEqual(["one", "two", "three", "four", "five"]);
});

test("keptReasons #97: a company fact from the summary never pushes out the reason STOP showed", () => {
  const text = `one two three four five. ${TEXT}`;
  const withFact = (quote: string) => ({ quote, why: "w", fact: { id: quote, sourceName: "x", sourceUrl: "https://example.com", checkedOn: "2026-12-25" } });
  const heard = [CODE, ...["one", "two", "three", "four"].map(withFact)];
  const got = reasonsAfterSummary(call({ fullText: text, reasons: heard }), [withFact("five")], "stop", "stop");
  expect(got.reasons[0]).toEqual(CODE);
  expect(got).toMatchObject({ more: 1, reasons: { length: MAX_KEPT_REASONS } });
});

test("keptReasons #97: a false alarm keeps the reasons on screen at the press first", () => {
  expect(keptReasons(call({ falseAlarm: true }), [LESSER], "stop", "careful")).toEqual([CODE, LESSER]);
});

test("Be careful only promises a reason below when a reason is listed",()=>{
  for(const lang of ["en","fr","es"] as const){
    const t=messages(lang);
    const careful=call({verdict:"careful",reasons:[]});
    expect(verdictCopy(careful,t).body).toBe(t.summary.verdict.careful.body);
    expect(summarySpeechText(careful,t)).not.toContain(t.summary.carefulSeeBelow);
    const withReason={...careful,reasons:[CODE]};
    expect(verdictCopy(withReason,t).body).toBe(`${t.summary.verdict.careful.body} ${t.summary.carefulSeeBelow}`);
    expect(summarySpeechText(withReason,t)).toContain(t.summary.carefulSeeBelow);
    expect(verdictCopy(call({falseAlarm:true,reasons:[]}),t).body).toBe(t.summary.verdict.careful.body);
    expect(verdictCopy(withReason,t,false).body).toBe(t.summary.verdict.careful.body);
  }
});
