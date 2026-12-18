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
  // House rule 1 ("press" for buttons). Designer: "click" may be clearer for a browser icon.
  { rule: "press-for-buttons", id: "lib/listening/problems:your-browser-is-blocking-the-microphone", note: "problem a, designer" },
  { rule: "press-for-buttons", id: "app/problem/ProblemPanel:your-browser-is-blocking-the-microphone", note: "problem a, designer" },
  // Tone: "please". The STOP asks are the designer's call (house conflict 6).
  { rule: "no-please", id: "app/welcome/WelcomeScreen:please-check-the-email-address", note: "fix in 54b" },
  { rule: "no-please", id: "app/welcome/WelcomeScreen:please-add-their-name", note: "fix in 54b" },
  { rule: "no-please", id: "lib/helper-email/display:please-call-x", note: "STOP ask, designer" },
  { rule: "no-please", id: "lib/helper-email/display:i-couldn-t-email-x-please", note: "STOP ask, designer" },
  { rule: "no-please", id: "lib/listening/problems:please-open-this-page-in-chrome", note: "problem e, fix in 54b" },
  { rule: "no-please", id: "lib/server/helper-email/compose:a-possible-scam-call-please-check", note: "email subject, slice 53" },
  { rule: "no-please", id: "lib/server/helper-email/compose:a-possible-scam-call-please-check-2", note: "email subject, slice 53" },
  // Word list: "just". The words a person says out loud; designer.
  { rule: "no-filler-words", id: "app/listening/AdvicePanel:just-so-you-know-this-call", note: "Say this line, designer" },
  { rule: "no-filler-words", id: "app/welcome/WelcomeScreen:just-so-you-know-this-call", note: "Say this line, designer" },
  // Serial commas (PM: adopted).
  { rule: "serial-comma", id: "app/listening/AdvicePanel:your-password-pin-or-card-number", note: "fix in 54b" },
  { rule: "serial-comma", id: "app/listening/AdvicePanel:gift-cards-crypto-or-a-money", note: "fix in 54b" },
  { rule: "serial-comma", id: "lib/listening/problems:please-open-this-page-in-chrome", note: "problem e, fix in 54b" },
];

const rows = listAppStrings(ROOT);
const byId = new Map(rows.map((r) => [r.id, r]));
const key = (rule: string, id: string) => `${rule} ${id}`;
const known = new Set(KNOWN.map((k) => key(k.rule, k.id)));

test("the inventory finds the app's words, with unique ids", () => {
  expect(rows.length).toBeGreaterThan(100);
  expect(new Set(rows.map((r) => r.id)).size).toBe(rows.length);
  const texts = rows.map((r) => r.text);
  for (const t of ["Start listening", "I hung up", "This is a false alarm", "Hang up the phone now."]) expect(texts).toContain(t);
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
