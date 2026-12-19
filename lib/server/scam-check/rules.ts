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
