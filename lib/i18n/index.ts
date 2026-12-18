// Slice 49 (issue 14): the language mechanism. A plain typed dictionary, no library.
// Phase (a): English only. `lang` is always "en" and nothing offers a choice yet;
// French and Spanish (phase b) add fr.ts and es.ts typed `Messages`.
//
// This module is plain TypeScript, safe on the server (the helper email, page
// metadata). The React side (LangProvider, useT) is in ./react.tsx.

import { en } from "./en";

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

export type Lang = "en" | "fr" | "es";

export const LANGS: readonly Lang[] = ["en"];

export const DEFAULT_LANG: Lang = "en";

const DICTIONARIES: Record<Lang, Messages | undefined> = { en, fr: undefined, es: undefined };

/** The words for a language; English for any language not written yet. */
export function messages(lang: Lang): Messages {
  return DICTIONARIES[lang] ?? en;
}

function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANGS as readonly string[]).includes(value);
}

/**
 * The language to show: the saved choice if there is one, otherwise the first
 * browser language we have ("fr-CA" counts as "fr"), otherwise English.
 */
export function pickLang(navigatorLanguages: readonly string[] | undefined, saved?: string | null): Lang {
  if (isLang(saved)) return saved;
  for (const tag of navigatorLanguages ?? []) {
    const base = tag.toLowerCase().split("-")[0];
    if (isLang(base)) return base;
  }
  return DEFAULT_LANG;
}
