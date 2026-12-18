"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_LANG, en, messages, offeredLangs, type Lang, type Messages } from "./index";
import { resolveClientLang, writeSavedLang } from "./client";
import { listeningBarStore } from "@/lib/listening/top-bar-store";

// Slice 49 (issue 14): the words for the screen, from context. Without a
// provider (a test rendering one component) the words are English.
//
// Phase (b): with no `lang` prop the provider chooses the language in the
// browser (lib/i18n/client.ts). The server renders English; the choice is
// applied right after hydration, with <html lang> to match (the layout keeps
// suppressHydrationWarning). A choice made while listening is saved at once
// but shown after the call (PLAN decision 2: the language is fixed for the call).

type LangValue = {
  lang: Lang;
  t: Messages;
  /** The languages the selector offers (English plus each fully reviewed one). */
  offered: readonly Lang[];
  setLang: (lang: Lang) => void;
};

const LangContext = createContext<LangValue>({ lang: DEFAULT_LANG, t: en, offered: [DEFAULT_LANG], setLang: () => {} });

export function LangProvider({ lang: fixed, children }: { lang?: Lang; children: ReactNode }) {
  const [chosen, setChosen] = useState<Lang>(fixed ?? DEFAULT_LANG);
  const pending = useRef<Lang | null>(null);

  useLayoutEffect(() => {
    if (fixed) return;
    setChosen(resolveClientLang());
    // A choice made during a call waits for the call to end.
    const unsubscribe = listeningBarStore.subscribe(() => {
      if (!listeningBarStore.get() && pending.current) {
        setChosen(pending.current);
        pending.current = null;
      }
    });
    return () => {
      unsubscribe();
    };
  }, [fixed]);

  const lang = fixed ?? chosen;

  useLayoutEffect(() => {
    if (fixed) return;
    document.documentElement.lang = lang;
  }, [fixed, lang]);

  const setLang = useCallback((next: Lang) => {
    writeSavedLang(next);
    if (listeningBarStore.get()) pending.current = next;
    else setChosen(next);
  }, []);

  const value = useMemo<LangValue>(
    () => ({ lang, t: messages(lang), offered: offeredLangs(), setLang }),
    [lang, setLang],
  );
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

/** The dictionary for the current language. */
export function useT(): Messages {
  return useContext(LangContext).t;
}

export function useLang(): Lang {
  return useContext(LangContext).lang;
}

/** The language row's state: the current language, what is offered, and the setter. */
export function useLangChoice(): Pick<LangValue, "lang" | "offered" | "setLang"> {
  const { lang, offered, setLang } = useContext(LangContext);
  return { lang, offered, setLang };
}
