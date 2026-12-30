// Slice 49 (issue 14), phase (b): the browser side of choosing a language.
// - ?lang=fr / ?lang=es (review only) is kept for the tab in sessionStorage, so
//   it survives navigation and reloads; ?lang=en ends it.
// - The person's choice is saved in the same localStorage entry as text size and
//   contrast (mch.settings, field `lang`).
// - Otherwise the first offered browser language, otherwise English.

import { cleanPath } from "@/lib/route-path";
import { SETTINGS_STORAGE_KEY } from "@/lib/settings";
import { DEFAULT_LANG, isLang, pickLang, type Lang } from "./index";
import { previewLangFrom } from "./preview";

/** Set at build time by next.config.ts: "off" in production, where ?lang= is ignored. */
const PREVIEW_ALLOWED = process.env.MCH_LANG_PREVIEW !== "off";

export const LANG_PREVIEW_KEY = "mch.langPreview";

/** The language saved with the readability settings, if any. */
export function readSavedLang(): Lang | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "null") as { lang?: unknown } | null;
    return raw && isLang(raw.lang) ? raw.lang : null;
  } catch {
    return null;
  }
}

/** Save the choice next to the readability settings, keeping them. */
export function writeSavedLang(lang: Lang): void {
  try {
    const raw = JSON.parse(window.localStorage.getItem(SETTINGS_STORAGE_KEY) ?? "null");
    const next = raw && typeof raw === "object" ? { ...raw, lang } : { lang };
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // A full or blocked localStorage must not break the choice for this visit.
  }
  try {
    window.sessionStorage.removeItem(LANG_PREVIEW_KEY);
  } catch {
    // ignore
  }
}

function readPreview(): string | null {
  try {
    if (!PREVIEW_ALLOWED) {
      window.sessionStorage.removeItem(LANG_PREVIEW_KEY);
      return null;
    }
    const fromUrl = cleanPath(window.location.pathname) === "/privacy" ? null : new URLSearchParams(window.location.search).get("lang");
    if (isLang(fromUrl)) {
      if (fromUrl === DEFAULT_LANG) window.sessionStorage.removeItem(LANG_PREVIEW_KEY);
      else window.sessionStorage.setItem(LANG_PREVIEW_KEY, fromUrl);
    }
    return previewLangFrom(PREVIEW_ALLOWED, isLang(fromUrl) ? fromUrl : null, window.sessionStorage.getItem(LANG_PREVIEW_KEY));
  } catch {
    return null;
  }
}

/** The language this browser tab should show now. */
export function resolveClientLang(): Lang {
  if (typeof window === "undefined") return DEFAULT_LANG;
  return pickLang(navigator.languages, readSavedLang(), readPreview());
}
