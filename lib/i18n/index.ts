// Slice 49 (issue 14): the language mechanism. A plain typed dictionary, no library.
// Phase (a): English extracted. Phase (b): French (fr.ts) and Spanish (es.ts),
// typed `Messages`, each with a per-string REVIEWED flag (fr.reviewed.ts,
// es.reviewed.ts). A language is offered only when every one of its strings is
// reviewed; until then it is reachable with ?lang=fr / ?lang=es for review.
//
// This module is plain TypeScript, safe on the server (the helper email, page
// metadata). The React side (LangProvider, useT) is in ./react.tsx.

import { en } from "./en";
import { fr } from "./fr";
import { es } from "./es";
import { frReviewed } from "./fr.reviewed";
import { esReviewed } from "./es.reviewed";
import { langPreviewAllowedFor } from "./preview";

export { en };

/** The dictionary's shape with every English string widened to `string`. */
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => Widen<R>
    : T extends readonly (infer U)[]
      ? readonly Widen<U>[]
      : { readonly [K in keyof T]: Widen<T[K]> };

export type Messages = Widen<typeof en>;

/** Every string's dotted key ("listening.advice.stop.word"); lists and functions are one key each. */
type Paths<T, P extends string = ""> = T extends string | readonly unknown[] | ((...args: never[]) => unknown)
  ? P
  : { [K in keyof T & string]: Paths<T[K], P extends "" ? K : `${P}.${K}`> }[keyof T & string];

export type MessageKey = Paths<typeof en>;

/** One REVIEWED flag per key. Only the reviewer seat sets one to true. */
export type ReviewedFlags = Record<MessageKey, boolean>;

export type Lang = "en" | "fr" | "es";

/** Every language the app has words for. */
export const LANGS: readonly Lang[] = ["en", "fr", "es"];

export const DEFAULT_LANG: Lang = "en";

/** Each language in its own name, for the language row. */
export const LANG_NAMES: Record<Lang, string> = { en: "English", fr: "Français", es: "Español" };

const DICTIONARIES: Record<Lang, Messages> = { en, fr, es };

/** The per-string REVIEWED flags. English is the source, so it has none. */
export const REVIEWED: Record<Exclude<Lang, "en">, ReviewedFlags> = { fr: frReviewed, es: esReviewed };

/** The helper email's keys: reviewed separately, because the email has its own fallback. */
function isEmailKey(key: string): boolean {
  return key.startsWith("email.");
}

/**
 * True when the reviewer has passed every on-screen string of the language. English always.
 * The email.* keys don't count (PM default, 2026-12-18): an unreviewed email falls back to
 * English as a whole (see emailLang), so it never holds back the screens.
 */
export function isReviewed(lang: Lang, flags?: ReviewedFlags): boolean {
  if (lang === "en") return true;
  return Object.entries(flags ?? REVIEWED[lang]).every(([key, flag]) => isEmailKey(key) || flag === true);
}

/**
 * The language the helper email is written in: the call's language when every one of its
 * email.* strings is reviewed, otherwise English for the whole email (never a mix).
 * While the selector is off, live-site emails are English; previews retain the review gate.
 * The email also uses the verdict lines (summary.verdict); they are on-screen strings.
 */
export function emailLang(lang: Lang, flags?: ReviewedFlags): Lang {
  if (lang === "en" || (!LANGUAGE_SELECTOR_ON && !langPreviewAllowedFor(process.env.VERCEL_ENV))) return "en";
  const all = flags ?? REVIEWED[lang];
  const emailReviewed = Object.entries(all).every(([key, flag]) => !isEmailKey(key) || flag === true);
  return emailReviewed && isReviewed(lang, all) ? lang : "en";
}

/**
 * PM 2026-12-18 05:28Z: the language selector is OFF until French and Spanish pass the fit
 * matrix on the large-print look. Off: only English is offered (no Language row, no
 * switch from the browser's language); ?lang=fr / ?lang=es still reach them for review.
 * Turning it on offers every language that passes the REVIEWED gate (reviewedLangs).
 * Off again (issue 308) until fr/es are fully reviewed and the owner says to switch on.
 */
export const LANGUAGE_SELECTOR_ON = false;

/** The gate: English, plus each language whose on-screen strings are all reviewed. */
export function reviewedLangs(reviewed: Record<Exclude<Lang, "en">, ReviewedFlags> = REVIEWED): Lang[] {
  return LANGS.filter((lang) => lang === "en" || isReviewed(lang, reviewed[lang]));
}

/** The languages the selector offers: the gate's, while the selector is on; English only while it is off. */
export function offeredLangs(on: boolean = LANGUAGE_SELECTOR_ON): Lang[] {
  return on ? reviewedLangs() : [DEFAULT_LANG];
}

/** The words for a language. */
export function messages(lang: Lang): Messages {
  return DICTIONARIES[lang] ?? en;
}

/** The Intl locale for dates and times; undefined is the browser's own (English, unchanged). */
export function localeOf(t: Messages): string | undefined {
  return t.format.locale || undefined;
}

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANGS as readonly string[]).includes(value);
}

/**
 * The language to show.
 * 1. `preview` (?lang=fr / ?lang=es, for review): any language, reviewed or not.
 * 2. The saved choice, if that language is offered.
 * 3. The first browser language that is offered ("fr-CA" counts as "fr").
 * 4. English.
 */
export function pickLang(
  navigatorLanguages: readonly string[] | undefined,
  saved?: string | null,
  preview?: string | null,
  offered: readonly Lang[] = offeredLangs(),
): Lang {
  if (isLang(preview)) return preview;
  if (isLang(saved) && offered.includes(saved)) return saved;
  for (const tag of navigatorLanguages ?? []) {
    const base = tag.toLowerCase().split("-")[0];
    if (isLang(base) && offered.includes(base)) return base;
  }
  return DEFAULT_LANG;
}
