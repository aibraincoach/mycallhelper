// Conservative cleanup of two transcription artifacts seen on the live call
// (live-proof 2026-12-20): the model hallucinating on trailing silence.
//
//   - a lone stray character from a non-Latin script at the end of a completed
//     turn ("... in no time at all. 哦"); the app listens in en, fr or es, where
//     a single non-Latin letter is not a word;
//   - the same lowercase one-word sentence repeated at the end of a longer
//     sentence ("... so I can fix it. it."), including across a commit
//     boundary ("... fix it." + "it. We've ...").
//
// Real speech is left alone: a repeated full sentence, a capitalised "No. No.",
// single Latin words ("à", "y", "I") and any other language stay unchanged.

const LETTER = /\p{L}/u;
const LATIN = /\p{Script=Latin}/u;
const PUNCT_EDGE = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;
/** A lowercase word and its closing punctuation, e.g. "it.". */
const LOWER_WORD_SENTENCE = /^([\p{Ll}][\p{L}'’]*)([.!?])$/u;

/** True when a whitespace token is one letter from a script other than Latin (punctuation ignored). */
function isStraySingleLetter(token: string): boolean {
  const base = token.replace(PUNCT_EDGE, "");
  if ([...base].length !== 1) return false;
  return LETTER.test(base) && !LATIN.test(base);
}

/** Drop trailing tokens that are a lone non-Latin letter (the trailing-silence hallucination). */
export function dropStrayTrailingChar(text: string): string {
  const tokens = text.trim().split(/\s+/);
  while (tokens.length && isStraySingleLetter(tokens[tokens.length - 1]!)) tokens.pop();
  return tokens.join(" ");
}

/** True when the text before a final word ends a longer sentence (not just that word). */
function followsLongerSentence(before: string): boolean {
  const trimmed = before.trimEnd();
  return trimmed.length > 0 && !/[.!?]$/.test(trimmed);
}

/** Collapse a repeated lowercase one-word sentence ending a longer sentence: "... fix it. it." -> "... fix it." */
export function collapseRepeatedWordSentence(text: string): string {
  const m = /^(.*\S)\s+(\S+)$/u.exec(text);
  if (!m) return text;
  const before = m[1]!;
  const last = LOWER_WORD_SENTENCE.exec(m[2]!);
  if (!last) return text;
  const word = `${last[1]}${last[2]}`;
  if (!before.endsWith(` ${word}`)) return text;
  const earlier = before.slice(0, before.length - word.length);
  if (!followsLongerSentence(earlier)) return text;
  return before;
}

/**
 * Drop a leading repeated lowercase one-word sentence when the previous turn ended a
 * longer sentence with the same word ("... fix it." + "it. We've ..." -> "We've ...").
 */
export function collapseLeadingRepeat(previous: string, next: string): string {
  const trimmedPrev = previous.trimEnd();
  const m = /^(.*\S)\s+(\S+)$/u.exec(trimmedPrev);
  if (!m) return next;
  const last = LOWER_WORD_SENTENCE.exec(m[2]!);
  if (!last) return next;
  if (!followsLongerSentence(m[1]!)) return next;
  const word = `${last[1]}${last[2]}`;
  if (next === word) return "";
  if (next.startsWith(`${word} `)) return next.slice(word.length + 1);
  return next;
}

/** Clean one completed transcript for a call in `lang` (en, fr or es). */
export function cleanCompletedTranscript(text: string, lang: string = "en"): string {
  let out = text.trim();
  if (lang === "en" || lang === "fr" || lang === "es") out = dropStrayTrailingChar(out);
  return collapseRepeatedWordSentence(out);
}
