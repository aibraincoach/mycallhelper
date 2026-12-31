"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cleanPath } from "@/lib/route-path";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/v5/Button";
import { MoreBelow } from "@/components/MoreBelow";
import { en } from "@/lib/i18n";
import { fr } from "@/lib/i18n/fr";
import { NOTICE_ACK, NOTICE_ACK_KEY } from "@/lib/privacy/visit";
import { frenchPrivacySpacing } from "@/lib/privacy/text";
import styles from "./privacy-entry.module.css";

type Language = "en" | "fr";
export type NoticeDisplay = { initialLanguage: Language; rememberOnDevice: boolean } | null;
const PrivacyContext = createContext<{ language: Language; setLanguage: (value: Language) => void; showing: boolean }>({ language: "en", setLanguage: () => {}, showing: false });
export const usePrivacyLanguage = () => useContext(PrivacyContext);

const words = {
  en: {
    title: "About your privacy", organisation: "My Call Helper is run by the AI Braintrust Foundation, a nonprofit in Alberta, Canada.",
    sent: en.privacyNotice.sent, transfer: "These companies may handle your call outside your country or province. Your notes stay on this device until you delete them.",
    read: "Read the full privacy notice", more: "More below", footer: "Privacy",
  },
  fr: {
    title: "Votre vie privée", organisation: "My Call Helper est géré par l'AI Braintrust Foundation, un organisme sans but lucratif de l'Alberta, au Canada.",
    sent: fr.privacyNotice.sent, transfer: "Ces entreprises peuvent traiter votre appel à l'extérieur de votre pays ou de votre province. Vos notes restent sur cet appareil jusqu'à ce que vous les supprimiez.",
    read: "Lire l'avis de confidentialité complet", more: "Plus bas", footer: "Vie privée",
  },
};

function eligible(path: string) {
  return path !== "/privacy" && path !== "/listening" && path !== "/helper/confirm";
}

export function PrivacyEntry({ policy, header, children }: { policy: NoticeDisplay; header: ReactNode; children: ReactNode }) {
  const path = cleanPath(usePathname());
  const [language, setLanguage] = useState<Language>(policy?.initialLanguage ?? "en");
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const focusAfterOk = useRef(false);
  const notice = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const visible = !!policy && !dismissed && eligible(path);

  const dismiss = () => {
    setDismissed(true);
    if (policy?.rememberOnDevice) {
      try { localStorage.setItem(NOTICE_ACK_KEY, NOTICE_ACK); } catch { /* storage unavailable */ }
    }
  };

  useLayoutEffect(() => {
    if (policy?.rememberOnDevice) {
      try { if (localStorage.getItem(NOTICE_ACK_KEY) === NOTICE_ACK) setDismissed(true); } catch { /* storage unavailable */ }
    }
  }, [policy]);

  useEffect(() => {
    if (policy && path === "/privacy" && !dismissed) dismiss();
  }, [path, policy, dismissed]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!visible || !notice.current || !content.current || !actions.current) return;
    const panel = notice.current, words = content.current, button = actions.current;
    root.setAttribute("data-privacy-panel", "true");
    const measure = () => {
      const previous = panel.dataset.expanded;
      // Measure the compact panel's intrinsic size even while the large
      // version is displayed. Otherwise the wider desktop column can
      // shrink the text and flip the mode back on the next observer tick.
      if (previous === "true") panel.dataset.expanded = "false";
      const padding = parseFloat(getComputedStyle(panel).paddingTop) + parseFloat(getComputedStyle(panel).paddingBottom);
      // Both phone and desktop use the notice's natural height. The
      // desktop has words and actions side by side; the phone stacks them.
      const phone = window.innerWidth < 600;
      const needs = phone
        ? words.getBoundingClientRect().height + button.getBoundingClientRect().height + padding + 16
        : Math.max(words.getBoundingClientRect().height, button.getBoundingClientRect().height) + padding;
      const full = needs > window.innerHeight * 0.8;
      panel.dataset.expanded = previous;
      setExpanded(full);
      root.style.setProperty("--privacy-panel-height", `${panel.getBoundingClientRect().height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(words); observer.observe(button); observer.observe(panel);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect(); window.removeEventListener("resize", measure);
      root.removeAttribute("data-privacy-panel");
      root.style.removeProperty("--privacy-panel-height");
      root.removeAttribute("data-privacy-expanded");
    };
  }, [visible]);

  useLayoutEffect(() => {
    if (!visible) return;
    document.documentElement.toggleAttribute("data-privacy-expanded", expanded);
    if (notice.current) document.documentElement.style.setProperty("--privacy-panel-height", `${notice.current.getBoundingClientRect().height}px`);
  }, [visible, expanded]);

  useLayoutEffect(() => {
    if (visible || !focusAfterOk.current) return;
    focusAfterOk.current = false;
    const heading = document.querySelector<HTMLElement>("main h1, main [role=heading][aria-level='1']") ?? document.querySelector<HTMLElement>("main h2");
    if (!heading) return;
    if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const clicked = (event: MouseEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-privacy-notice], [data-testid="text-size-trigger"], [data-testid="readability-controls"], [data-testid="display-backdrop"]') &&
          event.target.closest("button,a[href]")) dismiss();
    };
    document.addEventListener("click", clicked, true);
    return () => document.removeEventListener("click", clicked, true);
  }, [visible, policy]);

  const w = words[language];
  const copy = language === "fr" ? frenchPrivacySpacing : (value: string) => value;
  return <PrivacyContext.Provider value={{language,setLanguage,showing:visible}}>
    {header}
    {visible && <section ref={notice} className={styles.notice} data-privacy-notice="true" data-testid="privacy-notice" data-expanded={expanded} data-v5-screen="" role="region" aria-label={w.title} lang={language}>
      <div className={styles.scroll} ref={scroll}>
        <div ref={content} className={styles.words}>
          <h2>{w.title}</h2>
          <p>{copy(w.organisation)}</p>
          <p>{copy(w.sent)}</p>
          <p>{copy(w.transfer)}</p>
          <div className={styles.links}>
          <Link href={`/privacy?notice=${language}`} className={styles.read} onClick={dismiss}>{w.read}</Link>
          {policy?.initialLanguage === "fr" && <button type="button" className={styles.language} data-testid="privacy-language" lang={language === "fr" ? "en" : "fr"} onClick={()=>setLanguage(language === "fr" ? "en" : "fr")}>{language === "fr" ? "English" : "Français"}</button>}
          </div>
          <span ref={end} className={styles.end} aria-hidden="true" />
        </div>
      </div>
      {expanded && <MoreBelow target={end} scroller={scroll} label={w.more}/>}
      <div ref={actions} className={styles.actions}>
        <Button kind="main" onClick={()=>{focusAfterOk.current=true; dismiss();}} data-testid="privacy-ok">OK</Button>
      </div>
    </section>}
    {children}
  </PrivacyContext.Provider>;
}

export function PrivacyFooter() {
  const path = cleanPath(usePathname());
  const ref = useRef<HTMLElement>(null);
  const { language: lang } = usePrivacyLanguage();
  const show = path !== "/privacy" && path !== "/listening";
  useLayoutEffect(() => {
    if (!show || !ref.current) return;
    const footer = ref.current;
    const measure = () => {
      const docks = [...document.querySelectorAll<HTMLElement>("main [data-v5-page-dock]")];
      const height = Math.max(0, ...docks.filter(el => getComputedStyle(el).position === "fixed").map(el=>el.getBoundingClientRect().height));
      footer.style.paddingBottom = `${height ? height + 16 : 0}px`;
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.querySelector("main.page")!);
    for (const dock of document.querySelectorAll("main [data-v5-page-dock]")) observer.observe(dock);
    window.addEventListener("resize",measure);
    return () => {observer.disconnect();window.removeEventListener("resize",measure);};
  },[path,show]);
  return show ? <footer ref={ref} className={styles.footer}><Link href={`/privacy?notice=${lang}`} data-testid="privacy-footer" lang={lang}>{lang === "fr" ? "Vie privée" : "Privacy"}</Link></footer> : null;
}
