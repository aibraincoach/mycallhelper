"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TextControls } from "@/components/TextControls";
import { getAllCalls, setStoredSettings } from "@/lib/db";
import { useT } from "@/lib/i18n/react";
import { formatElapsed, listeningBarStore, spokenElapsed, spokenProblemElapsed, spokenSampleElapsed, spokenStoppedElapsed } from "@/lib/listening/top-bar-store";
import { DEFAULT_SETTINGS, applySettings, readSettings, writeSettings, type Settings } from "@/lib/settings";
import styles from "./top-bar.module.css";

export function TopBar() {
  const t = useT();
  const pathname = usePathname();
  const listening = useSyncExternalStore(listeningBarStore.subscribe, listeningBarStore.get, () => null);
  const [hasCall, setHasCall] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [now, setNow] = useState(Date.now);
  const [hydrated, setHydrated] = useState(false);
  const [compact, setCompact] = useState(false);
  const [hideName, setHideName] = useState(false);
  const [hideMark, setHideMark] = useState(false);
  const [wrapStatus, setWrapStatus] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const wordsRef = useRef<HTMLSpanElement>(null);
  const fullSizeRef = useRef<HTMLSpanElement>(null);
  const shortSizeRef = useRef<HTMLSpanElement>(null);
  const helpRef = useRef<HTMLAnchorElement>(null);
  const callsRef = useRef<HTMLAnchorElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const inCall = listening !== null;

  useEffect(() => {
    const saved = readSettings();
    applySettings(saved);
    setSettings(saved);
    setHydrated(true);
  }, []);
  useEffect(() => {
    let current = true;
    const refresh = () => void getAllCalls().then(calls => { if (current) setHasCall(calls.length > 0); }).catch(() => {});
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("mch:calls-changed", refresh);
    return () => { current = false; window.removeEventListener("focus", refresh); window.removeEventListener("mch:calls-changed", refresh); };
  }, [pathname]);
  useEffect(() => {
    if (!inCall) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [inCall]);

  const change = useCallback((next: Settings) => {
    setSettings(next);
    writeSettings(next);
    void setStoredSettings(next).catch(() => {});
  }, []);

  const elapsed = listening ? (listening.stopped ? listening.stoppedElapsedMs ?? 0 : now - listening.startedAt) : 0;
  const reconnecting = listening?.connecting && listening.level !== "ok";
  const status = listening?.connecting ? (reconnecting ? t.listening.v5.reconnecting : t.listening.connecting.line)
    : listening?.connectFailed || listening?.notHearing ? t.listening.v4.notListening : null;
  const timerWord = listening?.stopped ? t.topBar.stoppedWord : listening?.sampleDemo ? t.topBar.sampleLong : t.topBar.listeningWord;
  const timerText = `${timerWord.trimEnd()} ${formatElapsed(elapsed)}`;
  const headerText = status ?? timerText;
  const timerLabel = status ?? (listening?.problem ? spokenProblemElapsed(elapsed, t)
    : listening?.stopped ? spokenStoppedElapsed(elapsed, t)
    : listening?.sampleDemo ? spokenSampleElapsed(elapsed, t) : spokenElapsed(elapsed, t));
  const showCalls = hasCall && pathname !== "/my-calls";

  // Keep the row single-line: measure the full label first, then compact it,
  // then retain only the named mark if the complete wordmark still cannot fit.
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const measure = () => {
      if (!wordsRef.current || !fullSizeRef.current || !shortSizeRef.current) return;
      const css = getComputedStyle(header);
      const available = header.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
      const gap = parseFloat(css.columnGap) || 0;
      const minTap = 48;
      const mark = 32;
      const wordGap = 8;
      const brand = mark + wordGap + wordsRef.current.getBoundingClientRect().width;
      const help = helpRef.current?.getBoundingClientRect().width ?? 0;
      const calls = callsRef.current?.getBoundingClientRect().width ?? 0;
      const otherLinks = (help ? help + gap : 0) + (calls ? calls + gap : 0);
      const full = Math.max(minTap, fullSizeRef.current.getBoundingClientRect().width);
      const short = Math.max(minTap, shortSizeRef.current.getBoundingClientRect().width);
      const useShort = window.innerWidth < 600 && brand + gap + otherLinks + full > available;
      const size = useShort ? short : full;
      setCompact(useShort);
      const fullDoesNotFit = brand + gap + otherLinks + size > available;
      if (inCall && status) {
        // A connection status must remain readable at the selected text size.
        // Drop the mark before moving the words to a full-width second row.
        setHideName(false);
        setHideMark(fullDoesNotFit);
        setWrapStatus(wordsRef.current.getBoundingClientRect().width + gap + otherLinks + size > available);
      } else {
        setHideName(fullDoesNotFit);
        setHideMark(false);
        setWrapStatus(false);
      }
      document.documentElement.style.setProperty("--v5-header-height", `${header.getBoundingClientRect().height}px`);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    for (const ref of [wordsRef, fullSizeRef, shortSizeRef, helpRef, callsRef, timerRef]) {
      if (ref.current) observer.observe(ref.current);
    }
    let active = true;
    document.fonts.ready.then(() => { if (active) measure(); });
    measure();
    return () => { active = false; observer.disconnect(); document.documentElement.style.removeProperty("--v5-header-height"); };
  }, [inCall, showCalls, status, t.topBar.appName, t.textControls.textSize]);

  const mark = <Image src="/brand/v5-mark.svg" width={32} height={32} alt="" aria-hidden="true" unoptimized />;
  return (
    <header ref={headerRef} className={styles.bar} data-testid="top-bar" data-v5-header="" data-status-wrap={wrapStatus ? "true" : undefined} data-hydrated={hydrated ? "true" : undefined}>
      <div className={styles.measure} aria-hidden="true">
        <span ref={wordsRef} className={styles.wordmarkText}>{inCall ? headerText : t.topBar.appName}</span>
        <span ref={fullSizeRef} className={styles.actionText}>{t.textControls.textSize}</span>
        <span ref={shortSizeRef} className={styles.actionText}>{t.textControls.aa}</span>
      </div>
      {inCall ? (
        <>
          <div className={styles.brand} role={status ? "status" : "timer"} aria-label={timerLabel}
            data-testid={status ? (listening?.connecting && !reconnecting ? "connecting-bar-label" : "listening-status") : "listening-pill"} data-sample-demo={listening?.sampleDemo ? "true" : undefined}>
            {!hideMark && mark}
            <span ref={timerRef} className={styles.wordmarkText} aria-hidden="true">{status ?? <>{!hideName && `${timerWord.trimEnd()} `}<span data-testid="listening-timer">{formatElapsed(elapsed)}</span></>}</span>
          </div>
          <span role="status" className="visually-hidden" data-testid="listening-problem-status">{listening?.problemAnnouncement ?? ""}</span>
        </>
      ) : (
        <Link href={hasCall ? "/my-calls" : "/"} className={styles.brand} aria-label={t.topBar.appName} data-testid="top-bar-brand">
          {mark}
          {!hideName && <span className={styles.wordmarkText} data-testid="top-bar-title">{t.topBar.appName}</span>}
        </Link>
      )}
      <nav className={styles.actions} aria-label={t.topBar.appName}>
        {!inCall && showCalls && <Link ref={callsRef} href="/my-calls" className={`${styles.action} ${styles.calls}`} data-testid="top-bar-my-calls">{t.topBar.myCalls}</Link>}
        {!inCall && <Link ref={helpRef} href="/help" className={styles.action} data-testid="top-bar-help">{t.help.label}</Link>}
        <TextControls settings={settings} onChange={change} v5 compact={compact} />
      </nav>
    </header>
  );
}
