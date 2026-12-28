// Pure rules shared by the evaluator and, later, the in-call check (#21) and
// the summary (#22). No I/O.

export type Level = "ok" | "careful" | "stop";

export const LEVELS: readonly Level[] = ["ok", "careful", "stop"];

const RANK: Record<Level, number> = { ok: 0, careful: 1, stop: 2 };

export function isLevel(value: unknown): value is Level {
  return value === "ok" || value === "careful" || value === "stop";
}

export function rank(level: Level): number {
  return RANK[level];
}

/**
 * The app keeps the level from falling (packet §5: it only falls when the
 * person presses "This is a false alarm"), so the effective level is the
 * higher of the last effective level and what the model returned.
 */
export function effectiveLevel(lastLevel: Level, modelLevel: Level): Level {
  return RANK[modelLevel] > RANK[lastLevel] ? modelLevel : lastLevel;
}

/** Lowercase, straight quotes, single spaces — so a quote is compared on its words. */
export function normalizeForQuote(text: string): string {
  return text
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** A quote is verbatim if, after normalizing, it appears in the text so far. */
export function isVerbatimQuote(quote: string, textSoFar: string): boolean {
  const q = normalizeForQuote(quote).replace(/^["']+|["']+$/g, "").trim();
  if (!q) return false;
  return normalizeForQuote(textSoFar).includes(q);
}

/** Issue 384: the words of a text, in order: letters and digits only, NFC, lower case. */
function quoteWords(text: string): string[] {
  const words = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return words ? words.split(" ") : [];
}

/**
 * Issue 384 (PM, 2026-12-26): the display check for a warning's quote. Every word of the quote
 * must appear in the text, whole and in the same order; case, commas, full stops, guillemets
 * and other punctuation are ignored. A changed or added word, or part of a word, fails.
 * The false-alarm re-raise and the saved-call quote check use this same words-only rule.
 */
export function isQuoteInText(quote: string, text: string): boolean {
  const q = quoteWords(quote);
  if (!q.length) return false;
  const t = quoteWords(text);
  for (let i = 0; i + q.length <= t.length; i += 1) {
    let same = true;
    for (let j = 0; j < q.length; j += 1) {
      if (t[i + j] !== q[j]) {
        same = false;
        break;
      }
    }
    if (same) return true;
  }
  return false;
}

// Packet §1 rule 4 (never claim certainty) and rule 5 (plain words).
const BANNED: Array<{ label: string; pattern: RegExp }> = [
  { label: '"This is a scam"', pattern: /\bthis is a scam\b/i },
  { label: '"AI"', pattern: /\bai\b/i },
  { label: '"transcript"', pattern: /\btranscript/i },
  { label: '"session"', pattern: /\bsession/i },
  { label: '"analysis"', pattern: /\banaly[sz]/i },
  { label: '"sync"', pattern: /\bsync/i },
];

// Issue 228: the same plain-words rule for the French and Spanish output the
// language lines ask for (the words those lines name).
const BANNED_FR: Array<{ label: string; pattern: RegExp }> = [
  { label: '"IA"', pattern: /\bIA\b/ },
  { label: '"transcription"', pattern: /\btranscription/i },
  { label: '"session"', pattern: /\bsession/i },
  { label: '"analyse"', pattern: /\banalys/i },
  { label: '"synchronisation"', pattern: /\bsynchronisation/i },
];
const BANNED_ES: Array<{ label: string; pattern: RegExp }> = [
  { label: '"IA"', pattern: /\bIA\b/ },
  { label: '"transcripción"', pattern: /\btranscripci[oó]n/i },
  { label: '"sesión"', pattern: /\bsesi[oó]n/i },
  { label: '"análisis"', pattern: /\ban[aá]lisis/i },
  { label: '"sincronización"', pattern: /\bsincronizaci[oó]n/i },
];

/** Every banned phrase found in the given strings, with the text it was found in. */
export function wordingViolations(strings: string[], lang: "en" | "fr" | "es" = "en"): Array<{ rule: string; text: string }> {
  const list = lang === "fr" ? [...BANNED_FR, ...BANNED] : lang === "es" ? [...BANNED_ES, ...BANNED] : BANNED;
  const found: Array<{ rule: string; text: string }> = [];
  for (const text of strings) {
    for (const { label, pattern } of list) {
      if (pattern.test(text)) found.push({ rule: label, text });
    }
  }
  return found;
}
