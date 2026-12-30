import path from "node:path";
import { expect, test } from "@playwright/test";
import { listAppStrings, toTsv } from "../scripts/list-strings";
import { STYLE_CHECKS, styleHits, withPlaceholders, type StyleRow } from "./style-checks";

// Slice 54a (issue 172): our words follow docs/style.md. Node only, no browser: the checks run
// over the string inventory from scripts/list-strings.ts (the "app" surface: app/**,
// components/** and the lib files that hold screen copy). After slice 49 phase (a) the
// inventory reads lib/i18n/en.ts, the single source.
//
// KNOWN lists the hits on main when the guide landed. Each runs as test.fail, so the spec is
// green today and any NEW hit fails. When 54b fixes a string, its test.fail entry starts to
// pass, which Playwright reports as a failure: delete the entry then. The proposed fix for
// each is in the slice 54 audit table.

const ROOT = path.resolve(__dirname, "..");
const KNOWN: Array<{ rule: string; id: string; note: string }> = [

  // Designer Q3 (issue 172): the "Say this" line is spoken aloud to a caller; "just so you know"
  // stays. After slice 49 phase (a) the words live in the dictionary, one key for both screens.
  { rule: "no-filler-words", id: "lib/i18n/en:just-so-you-know-this-call", note: "Say this line, designer Q3: keep" },
  // Main V3/front-page copy (not #256): existing hits after the V3 redesign.
  { rule: "no-filler-words", id: "lib/i18n/en:said-just-now", note: "Main V3 live-strip label: keep" },
  { rule: "sentence-case-labels", id: "lib/i18n/en:questions-read-the-help", note: "Main front-page link: keep" },
  { rule: "sentence-case-labels", id: "lib/i18n/en:when-your-browser-asks-press", note: "Main mic-step copy: keep" },
  // Issue 463, PM ruling Dec 26: keep the approved names, exact browser label and leading tick.
  { rule: "sentence-case-labels", id: "lib/i18n/en:ftc-report-to-congress-december-2025", note: "Issue 463: FTC, Congress and December are names; keep" },
  { rule: "sentence-case-labels", id: "lib/i18n/en:canadian-anti-fraud-centre-march-2026", note: "Issue 463: Canadian Anti-Fraud Centre and March are names; keep" },
  { rule: "sentence-case-labels", id: "lib/i18n/en:canadian-anti-fraud-centre-at", note: "Issue 463: Canadian Anti-Fraud Centre is its name; keep" },
  { rule: "sentence-case-labels", id: "lib/i18n/en:i-pressed-block-by-mistake", note: "Issue 463: Block is the browser button's exact label; keep" },
  { rule: "serial-comma", id: "lib/i18n/en:we-give-general-information-not-legal", note: "Issue 463: this is not a list; false hit" },
  // Slice 252 (issue 252) courteous voice: PM-approved English rows add "please" to asks.
  // docs/style.md conflict 6 is open for the designer; these stay until ruled.
  { rule: "no-please", id: "lib/i18n/en:i-couldn-t-save-your-answer", note: "Issue 328, owner rule #252: keep" },
  { rule: "no-please", id: "lib/i18n/en:please-ask-the-person-who-added", note: "Issue 328, owner rule #252: keep" },
  { rule: "no-please", id: "lib/i18n/en:on-a-call-please-turn-on", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:your-browser-is-blocking-the-microphone", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:your-browser-is-blocking-the-microphone-2", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:i-can-t-give-advice-right", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:i-can-t-give-advice-right-2", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:it-stopped-when-the-screen-locked", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:it-didn-t-start-again-i", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:if-you-re-not-sure-about", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:i-didn-t-hear-anything-on", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:if-you-shared-any-information-please", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:i-couldn-t-hear-any-words", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:next-time-please-put-your-phone", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:delete-this-call-this-can-t", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:i-couldn-t-save-the-new", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:i-listen-for-45-minutes-at", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:i-couldn-t-hear-a-call", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:please-hang-up-if-anyone-asks", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:when-it-starts-please-tell-them", note: "Owner's courteous voice (issue 252), on the connecting screen (issue 466): keep" },
  { rule: "no-please", id: "lib/i18n/en:please-hang-up", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:please-hang-up-if-anyone-asks-2", note: "Slice 252 PM-approved courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:i-heard-the-words-but-i", note: "Issue 378 designer line, #252 courteous voice: keep" },
  // PR #487: "Everything said" is the tab's name and the words are the designer's.
  { rule: "sentence-case-labels", id: "lib/i18n/en:and-x-more-in-everything-said", note: "'Everything said' is the tab's name and the words are the designer's (PR #487): keep" },
  { rule: "no-please", id: "lib/i18n/en:i-couldn-t-read-the-person", note: "Issue 390 designer line, issue 252 courteous voice: keep" },
  { rule: "no-please", id: "lib/i18n/en:please-add-their-name-and-email", note: "owner rule #252" },
  { rule: "no-please", id: "lib/i18n/en:please-add-their-name", note: "owner rule #252" },
  { rule: "no-please", id: "lib/i18n/en:please-check-the-email-address", note: "owner rule #252" },
  { rule: "no-please", id: "lib/i18n/en:i-couldn-t-save-that-please", note: "owner rule #252" },
  { rule: "no-please", id: "lib/i18n/en:the-microphone-is-blocked-please-press", note: "owner rule #252" },
  { rule: "no-please", id: "lib/i18n/en:before-a-real-call-please-add", note: "Issue 311 designer line: keep" },
  { rule: "no-please", id: "lib/i18n/en:please-type-their-name", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:please-type-their-email", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:please-type-their-phone-number", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:they-may-still-be-on-this", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:when-you-press-the-button-your", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-won-t-email-you-about", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-won-t-email-you-about-2", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:one-moment-please", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-won-t-email-you-about-5", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-won-t-email-you-about-6", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:please-enter-a-name", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-m-still-saving-what-was", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-m-still-saving-this-call", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-m-still-writing-the-summary", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:please-wait-a-moment-i-ll", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-m-still-saving-what-was-2", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-checked-some-of-this-call", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:one-moment-please-i-m-checking", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:one-moment-please-i-m-checking-2", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-can-still-hear-the-call", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:if-they-ask-for-a-code", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:please-turn-up-your-phone-s", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:don-t-give-out-any-information", note: "Signed V5 wording" },
  { rule: "no-please", id: "lib/i18n/en:i-have-no-notes-for-this", note: "Signed V5 summary line 1c86702b4, owner rule #252" },
  { rule: "no-filler-words", id: "lib/i18n/en:said-just-now-2", note: "Signed V5 wording" },
  { rule: "serial-comma", id: "lib/i18n/en:if-they-ask-for-a-code", note: "Signed V5 wording" },
];

const rows = listAppStrings(ROOT);
const byId = new Map(rows.map((r) => [r.id, r]));
const key = (rule: string, id: string) => `${rule} ${id}`;
const known = new Set(KNOWN.map((k) => key(k.rule, k.id)));

test("the inventory finds the app's words, with unique ids", () => {
  expect(rows.length).toBeGreaterThan(100);
  expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  const texts = rows.map((r) => r.text);
  for (const t of ["Start listening", "I hung up", "This is a false alarm", "Hang up now."]) expect(texts).toContain(t);
  // Code is not copy: class names, imports and storage keys stay out.
  expect(texts.some((t) => /module\.css|^use client$|mch\.settings/.test(t))).toBe(false);
  expect(toTsv(rows).split("\n")[0]).toBe("id\tfile:line\tsurface\ttext");
});

test("each check catches its sample and passes its counter-sample", () => {
  const samples: Record<string, [string, string]> = {
    "press-for-buttons": ["Click Allow.", "Press Allow."],
    "no-exclamation": ["Well done!", "Well done."],
    "no-please": ["Please call Sarah.", "Call Sarah."],
    "no-filler-words": ["Just press Start.", "Press Start listening."],
    "sentence-case-labels": ["Save And Continue", "Save and continue"],
    "serial-comma": ["Chrome, Edge or Safari", "Chrome, Edge, or Safari"],
    spacing: ["Hang up  now.", "Hang up now."],
    "time-format": ["at 3:45 pm", "at 3:45 PM"],
    "banned-words": ["Your AI transcript", "Everything that was said"],
    "never-certain": ["This is a scam.", "This sounds like a scam."],
  };
  for (const check of STYLE_CHECKS) {
    const [bad, good] = samples[check.rule];
    expect(check.hit({ id: "sample", kind: "literal", text: bad }), `${check.rule}: ${bad}`).toBe(true);
    expect(check.hit({ id: "sample", kind: "literal", text: good }), `${check.rule}: ${good}`).toBe(false);
  }
  const labels = STYLE_CHECKS.find((c) => c.rule === "sentence-case-labels")!;
  for (const text of ["SAY THIS FIRST", "WHAT THEY SAID"]) expect(labels.hit({ id: "sample", kind: "literal", text }), text).toBe(false);
});

for (const check of STYLE_CHECKS) {
  test(`${check.rule} (${check.section}): no new hits`, () => {
    const fresh = styleHits(rows)
      .filter((h) => h.rule === check.rule && !known.has(key(h.rule, h.id)))
      .map((h) => `${h.id}: ${h.text}`);
    expect(fresh, "fix the string, see docs/style.md").toEqual([]);
  });
}

for (const k of KNOWN) {
  // issue 172: an existing hit, kept until 54b fixes it (or the designer rules to keep it).
  test.fail(`issue 172 known hit, ${k.rule}: ${k.id} (${k.note})`, () => {
    const check = STYLE_CHECKS.find((c) => c.rule === k.rule)!;
    const row: StyleRow | undefined = byId.get(k.id);
    expect(row !== undefined && check.hit(withPlaceholders(row))).toBe(false);
  });
}
