"use client";

import { startRefusalCopy } from "@/lib/listening/start-refusal-copy";
import { type MouseEvent, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { cleanPath } from "@/lib/route-path";
import { usePathname } from "next/navigation";
import { NotHearingMark } from "@/components/NotHearingMark";
import { TextControls } from "@/components/TextControls";
import { getAllCalls, setStoredSettings } from "@/lib/db";
import { useT } from "@/lib/i18n/react";
import { formatElapsed, listeningBarStore, spokenElapsed, spokenProblemElapsed, spokenSampleElapsed, spokenStoppedElapsed } from "@/lib/listening/top-bar-store";
import { DEFAULT_SETTINGS, applySettings, readSettings, writeSettings, type Settings } from "@/lib/settings";
import styles from "./top-bar.module.css";

export function TopBar() {
  const t = useT();
  const pathname = cleanPath(usePathname());
  const helperVisitor = pathname === "/helper/confirm";
  const currentListening = useSyncExternalStore(listeningBarStore.subscribe, listeningBarStore.get, () => null);
  const listening = helperVisitor ? null : currentListening;
  const [hasCall, setHasCall] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [now, setNow] = useState(Date.now);
  const [hydrated, setHydrated] = useState(false);
  const [compact, setCompact] = useState(false);
  const [hideName, setHideName] = useState(false);
  const [hideMark, setHideMark] = useState(false);
  const [smallStatus, setSmallStatus] = useState(false);
  const [splitRailTimer, setSplitRailTimer] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const wordsRef = useRef<HTMLSpanElement>(null);
  const fullSizeRef = useRef<HTMLSpanElement>(null);
  const shortSizeRef = useRef<HTMLSpanElement>(null);
  const helpRef = useRef<HTMLAnchorElement>(null);
  const callsRef = useRef<HTMLAnchorElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const ended = listening?.ended === true;
  const inCall = listening !== null && !ended;

  useEffect(() => {
    const saved = readSettings();
    applySettings(saved);
    setSettings(saved);
    setHydrated(true);
  }, []);
  useEffect(() => {
    if (helperVisitor) return;
    let current = true;
    const refresh = () => void getAllCalls().then(calls => { if (current) setHasCall(calls.length > 0); }).catch(() => {});
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("mch:calls-changed", refresh);
    return () => { current = false; window.removeEventListener("focus", refresh); window.removeEventListener("mch:calls-changed", refresh); };
  }, [pathname, helperVisitor]);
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
  const reconnecting = listening?.reconnecting || (listening?.connecting && listening.level !== "ok");
  const checkProblem = !listening?.notHearing && (listening?.notChecking || listening?.problem === "d");
  const status = reconnecting ? t.listening.v5.reconnecting : listening?.connecting ? t.listening.connecting.line
    : listening?.connectFailed || listening?.notHearing ? t.listening.v4.notListening
    : checkProblem ? t.listening.v4.notChecking : listening?.stopped ? t.listening.v4.stopped : null;
  const timerWord = listening?.sampleDemo ? t.topBar.sampleLong : t.topBar.listeningWord;
  const elapsedText = formatElapsed(elapsed);
  const measureText = status ?? `${timerWord.trimEnd()} ${elapsedText.padStart(5, "0")}`;
  const timerLabel = status ?? (listening?.problem ? spokenProblemElapsed(elapsed, t)
    : listening?.stopped ? spokenStoppedElapsed(elapsed, t)
    : listening?.sampleDemo ? spokenSampleElapsed(elapsed, t) : spokenElapsed(elapsed, t));
  const showCalls = !helperVisitor && hasCall && pathname !== "/my-calls" && !ended;
  const liveStatus = ended ? t.listening.v5.callEnded : inCall ? (listening?.problem && !reconnecting ? (listening.problemTitleAlreadySpoken ? "" : (listening.startRefusal ? startRefusalCopy(listening.startRefusal, !!listening.refusalRestart, !!listening.sampleDemo).title : t.problems[listening.problem].title)) : status ?? t.topBar.spokenListening) : "";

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
      const mark = checkProblem ? parseFloat(getComputedStyle(wordsRef.current).fontSize) : 32;
      const wordGap = 8;
      const brand = mark + wordGap + wordsRef.current.getBoundingClientRect().width;
      const help = helpRef.current?.getBoundingClientRect().width ?? 0;
      const calls = callsRef.current?.getBoundingClientRect().width ?? 0;
      const otherLinks = (help ? help + gap : 0) + (calls ? calls + gap : 0);
      const full = Math.max(minTap, fullSizeRef.current.getBoundingClientRect().width);
      const short = Math.max(minTap, shortSizeRef.current.getBoundingClientRect().width);
      const narrowLarge = !inCall && window.innerWidth < 360 && Number(document.documentElement.dataset.textStep) >= 3;
      const useShort = narrowLarge || (window.innerWidth < 600 && brand + gap + otherLinks + full > available);
      const size = useShort ? short : full;
      setCompact(useShort);
      const fullDoesNotFit = brand + gap + otherLinks + size > available;
      const rail = pathname === "/listening" && window.matchMedia("(min-width: 640px) and (max-height: 499.98px)").matches;
      setSplitRailTimer(rail && inCall && !status && brand > available);
      if (rail) {
        setCompact(!inCall && help + gap + full > available);
        setHideName(false);
        // A single long status word cannot wrap between words. As in the
        // normal header, drop the mark first and retain the full-size status.
        setHideMark(inCall && !!status && !/\s/.test(status) && brand > available);
        setSmallStatus(false);
        document.documentElement.style.setProperty("--v5-header-height", `${header.getBoundingClientRect().height}px`);
        return;
      }
      if (inCall) {
        // Keep one row. Drop the mark first, then use the Small text token.
        setHideName(false);
        setHideMark(fullDoesNotFit);
        const measuredWidth = wordsRef.current.getBoundingClientRect().width;
        const room = available - Math.max(8, gap) - otherLinks - size;
        const needsSmall = measuredWidth > room;
        setSmallStatus(needsSmall);
        if (needsSmall && measuredWidth > 0) {
          const bodySize = parseFloat(getComputedStyle(wordsRef.current).fontSize);
          const fitted = Math.floor(bodySize * room / measuredWidth * 100) / 100;
          header.style.setProperty("--v5-status-fit", `${fitted}px`);
        } else {
          header.style.removeProperty("--v5-status-fit");
        }
      } else {
        setHideName(narrowLarge || fullDoesNotFit);
        setHideMark(false);
        setSmallStatus(false);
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
  }, [inCall, showCalls, status, checkProblem, pathname, t.topBar.appName, t.textControls.textSize]);

  const onEndedLink = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!ended || !listening?.onEndedNavigate || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    listening.onEndedNavigate(href);
  };
  const brandHref = hasCall || ended ? "/my-calls" : "/";
  const mark = <Image src="/brand/v5-mark.svg" width={32} height={32} alt="" aria-hidden="true" unoptimized />;
  return (
    <header ref={headerRef} className={styles.bar} data-testid="top-bar" data-v5-header="" data-call-route={pathname === "/listening" ? "true" : undefined} data-status-small={smallStatus ? "true" : undefined} data-hydrated={hydrated ? "true" : undefined}>
      <div className={styles.measure} aria-hidden="true">
        <span ref={wordsRef} className={styles.wordmarkText}>{inCall ? measureText : t.topBar.appName}</span>
        <span ref={fullSizeRef} className={styles.actionText}>{t.textControls.textSize}</span>
        <span ref={shortSizeRef} className={styles.actionText}>{t.textControls.aa}</span>
      </div>
      {inCall ? (
        <>
          <div className={styles.brand} role={status ? undefined : "timer"} aria-label={timerLabel}
            data-testid={listening?.connecting && !reconnecting ? "connecting-bar-label" : listening?.connectFailed && listening.level === "ok" ? "listening-status" : "listening-pill"} data-problem={listening?.problem ?? undefined} data-sample-demo={listening?.sampleDemo ? "true" : undefined}>
            {!hideMark && (checkProblem ? <NotHearingMark className={styles.statusMark} /> : mark)}
            <span ref={timerRef} className={styles.wordmarkText} data-testid={status && !(listening?.connecting && !reconnecting) && !(listening?.connectFailed && listening.level === "ok") ? "listening-status" : undefined} data-problem={listening?.problem ?? undefined} aria-hidden="true">{status ?? <>{!hideName && (splitRailTimer ? <>{timerWord.trimEnd().replace(/\s*·$/, "")}<br /></> : `${timerWord.trimEnd()} `)}<span data-testid="listening-timer">{elapsedText}</span></>}</span>
          </div>
        </>
      ) : helperVisitor ? (
        <span className={styles.brand} data-testid="top-bar-brand">
          {mark}
          <span className={hideName ? "visually-hidden" : styles.wordmarkText} data-testid={hideName ? undefined : "top-bar-title"}>{t.topBar.appName}</span>
        </span>
      ) : (
        <Link href={brandHref} onClick={event => onEndedLink(event, brandHref)} className={styles.brand} aria-label={t.topBar.appName} data-testid="top-bar-brand" data-mark-only={hideName ? "true" : undefined}>
          {mark}
          {!hideName && <span className={styles.wordmarkText} data-testid="top-bar-title">{t.topBar.appName}</span>}
        </Link>
      )}
      <span role="status" aria-live="polite" aria-atomic="true" className="visually-hidden" data-testid="listening-problem-status">{liveStatus}</span>
      <span role="status" aria-live="polite" aria-atomic="true" className="visually-hidden" data-testid="listening-retry-status">{inCall ? listening?.problemAnnouncement ?? "" : ""}</span>
      <nav className={styles.actions} aria-label={t.topBar.appName}>
        {!inCall && showCalls && <Link ref={callsRef} href="/my-calls" className={`${styles.action} ${styles.calls}`} data-testid="top-bar-my-calls">{t.topBar.myCalls}</Link>}
        {!inCall && !helperVisitor && <Link ref={helpRef} href="/help" onClick={event => onEndedLink(event, "/help")} className={styles.action} data-testid="top-bar-help">{t.help.label}</Link>}
        <TextControls settings={settings} onChange={change} compact={compact} />
      </nav>
    </header>
  );
}
