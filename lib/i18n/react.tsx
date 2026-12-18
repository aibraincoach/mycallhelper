"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DEFAULT_LANG, en, messages, type Lang, type Messages } from "./index";

// Slice 49 (issue 14): the words for the screen, from context. Without a
// provider (a test rendering one component) the words are English.

type LangValue = { lang: Lang; t: Messages };

const LangContext = createContext<LangValue>({ lang: DEFAULT_LANG, t: en });

export function LangProvider({ lang = DEFAULT_LANG, children }: { lang?: Lang; children: ReactNode }) {
  return <LangContext.Provider value={{ lang, t: messages(lang) }}>{children}</LangContext.Provider>;
}

/** The dictionary for the current language. */
export function useT(): Messages {
  return useContext(LangContext).t;
}

export function useLang(): Lang {
  return useContext(LangContext).lang;
}
