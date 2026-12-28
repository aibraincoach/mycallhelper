// Slice 54a (issue 172): the automated checks from docs/style.md, as pure functions over
// strings, so tests/81-style-guide.spec.ts can run them with no browser.

export type StyleRow = { id: string; kind: string; text: string };

/** Proper nouns and on-screen labels that keep their capitals inside a label. */
const CAPITALS_ALLOWED = [
  "My Call Helper",
  "My calls",
  "Start listening",
  "Try again",
  "Chrome",
  "Edge",
  "Safari",
  "Allow",
  "Microphone",
  "Google",
  "iPad",
  "Sarah",
  "PIN",
  "STOP",
  "I'm",
  "I'll",
  "I've",
  "I",
];

/** Lists that the serial-comma check would misread: a comma before a clause, not a list. */
const NOT_A_LIST = [/, (?:please )?hang up and call back/, /, say you'll call/, /^.+\?\s/];

function stripAllowed(text: string): string {
  let t = text;
  // Whole words only: the "I" in "SAY THIS FIRST" is not the word "I".
  for (const phrase of CAPITALS_ALLOWED) t = t.replace(new RegExp(`(?<![A-Za-z])${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z])`, "g"), "x");
  return t;
}

/** A short label (no sentence ending) with a capital on a word after the first. */
function titleCase(row: StyleRow): boolean {
  const t = row.text.trim();
  if (/[.?!…:]$/.test(t) || t.split(/\s+/).length > 6) return false;
  const words = stripAllowed(t).split(/\s+/).slice(1);
  return words.some((w) => /^[A-Z][a-z]/.test(w));
}

/** "A, B or C" without the comma before "or" / "and". */
function missingSerialComma(row: StyleRow): boolean {
  if (NOT_A_LIST.some((re) => re.test(row.text))) return false;
  return /\b[\w']+(?: [\w']+){0,2}, [\w']+(?: [\w']+){0,3} (or|and) [\w']/.test(row.text) && !/, (or|and) /.test(row.text);
}

export type StyleCheck = { rule: string; section: string; hit: (row: StyleRow) => boolean };

export const STYLE_CHECKS: StyleCheck[] = [
  {
    rule: "press-for-buttons",
    section: "House rule 1",
    hit: (r) => /\b(click|clicks|clicking|tap|taps|tapping)\b/i.test(r.text),
  },
  { rule: "no-exclamation", section: "Tone", hit: (r) => /!/.test(r.text) },
  { rule: "no-please", section: "Tone; house conflict 6", hit: (r) => /\bplease\b/i.test(r.text) },
  {
    rule: "no-filler-words",
    section: "Tone; Word list",
    hit: (r) => /\bclick here\b|\bsimply\b|\bjust\b|\beasy\b|\be\.g\.|\bi\.e\.|\betc\./i.test(r.text),
  },
  { rule: "sentence-case-labels", section: "Capitalization", hit: titleCase },
  { rule: "serial-comma", section: "Serial commas", hit: missingSerialComma },
  { rule: "spacing", section: "Punctuation", hit: (r) => / {2}/.test(r.text) || / [,.;:!?](\s|$)/.test(r.text) },
  {
    rule: "time-format",
    section: "Dates and times",
    hit: (r) => /\b\d{1,2}(:\d{2})?\s?(am|pm|a\.m\.|p\.m\.)(?=\W|$)/.test(r.text) || /:00 ?(AM|PM)\b/.test(r.text) || /\d(AM|PM)\b/.test(r.text),
  },
  {
    rule: "banned-words",
    section: "House rule 3",
    // "AI Braintrust Foundation" is the maker's name (helper email), not the banned word.
    hit: (r) => /\bAI\b/.test(r.text.split("AI Braintrust Foundation").join("x")) || /\b(transcripts?|sessions?|analysis|sync)\b/i.test(r.text),
  },
  { rule: "never-certain", section: "House rule 2", hit: (r) => /\bthis is a scam\b/i.test(r.text) },
];

/** A template's {expression} parts become "x", so code inside them is never checked as words. */
export function withPlaceholders(row: StyleRow): StyleRow {
  return { ...row, text: row.text.replace(/\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, "x") };
}

export function styleHits(rows: StyleRow[]): Array<{ rule: string; id: string; text: string }> {
  const hits: Array<{ rule: string; id: string; text: string }> = [];
  for (const check of STYLE_CHECKS)
    for (const row of rows) if (check.hit(withPlaceholders(row))) hits.push({ rule: check.rule, id: row.id, text: row.text });
  return hits;
}
