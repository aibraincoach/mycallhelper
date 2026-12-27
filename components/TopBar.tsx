"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import styles from "./TopBar.module.css";
import { TextControls } from "./TextControls";
import { getAllCalls, setStoredSettings } from "@/lib/db";
import { isFirstVisitDone } from "@/lib/firstVisit";
import {
  formatElapsed,
  listeningBarStore,
  spokenElapsed,
  spokenProblemElapsed,
  spokenStoppedElapsed,
  spokenSampleElapsed,
} from "@/lib/listening/top-bar-store";
import {
  DEFAULT_SETTINGS,
  applySettings,
  readSettings,
  writeSettings,
  type Settings,
} from "@/lib/settings";
import { sampleReturnStore } from "@/lib/listening/sample-return";
import { useT } from "@/lib/i18n/react";

function SoundWaveMark({ animated = false }: { animated?: boolean }) {
  return (
    <svg
      className={animated ? `${styles.logo} ${styles.wave}` : styles.logo}
      viewBox="0 0 28 24"
      width={animated ? 20 : 28}
      height={animated ? 20 : 24}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="1" y="9" width="3" height="6" rx="1.5" fill="currentColor" />
      <rect x="6" y="6" width="3" height="12" rx="1.5" fill="currentColor" />
      <rect x="11" y="2" width="3" height="20" rx="1.5" fill="currentColor" />
      <rect x="16" y="6" width="3" height="12" rx="1.5" fill="currentColor" />
      <rect x="21" y="9" width="3" height="6" rx="1.5" fill="currentColor" />
    </svg>
  );
}

/**
 * Slice 47 (issue 149): the pill's mark while a listening problem is on. A "!" in a circle, the
 * same drawing as the problem card's icon, in the wave's box. It never moves.
 */
function AlertMark() {
  return (
    <svg
      className={`${styles.logo} ${styles.alertMark}`}
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      aria-hidden="true"
      focusable="false"
      data-testid="pill-alert-mark"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 7v6" strokeLinecap="round" />
      <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
    </svg>
  );
}

/** Slice 37 Part B: the pill's still "pause" mark (two bars in ink) while listening has stopped. */
function PauseMark() {
  return (
    <svg
      className={`${styles.logo} ${styles.pauseMark}`}
      viewBox="0 0 24 24"
      width={20}
      height={20}
      aria-hidden="true"
      focusable="false"
      data-testid="pill-pause-mark"
    >
      <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
      <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
    </svg>
  );
}

/** Warm boards (issue 236): the wordmark mark — two olive sound arcs around a warm-brown dot. */
function WordmarkMark() {
  return (
    <svg className={styles.wordmarkMark} viewBox="0 0 40 40" width="26" height="26" aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="5.2" fill="var(--color-ink)" />
      <path
        d="M12.2 11.8a11.5 11.5 0 0 0 0 16.4M27.8 11.8a11.5 11.5 0 0 1 0 16.4"
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
      <path
        d="M7 7a18.5 18.5 0 0 0 0 26M33 7a18.5 18.5 0 0 1 0 26"
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth="3.4"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  );
}

export type TopBarVariant = "home" | "back";

type TopBarProps = {
  /**
   * "home": the logo and "My Call Helper".
   * "back": a "My calls" button (packet §3, every screen except My calls).
   * Omitted: chosen from the route and the first-visit state, so the shared
   * layout needs no per-page wiring.
   */
  variant?: TopBarVariant;
};


/**
 * The live timer pill: the waveform/alert mark, the state word (problem/stopped/sample) and
 * the time ("0:13"). Rendered in the bottom bar while listening and in the top bar when the
 * bottom bar is not shown (short screens, STOP).
 */
export function ListeningPill() {
  const t = useT();
  const listening = useSyncExternalStore(listeningBarStore.subscribe, listeningBarStore.get, () => null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!listening) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [listening]);
  if (!listening) return null;
  // Slice 37 Part B: while stopped the time is frozen at the moment listening stopped.
  const stopped = listening.stopped === true;
  const elapsed = stopped ? (listening.stoppedElapsedMs ?? 0) : now - listening.startedAt;
  // Slice 47 (issue 149, designer ruling on 91): a problem wins over the sample look.
  const problem = listening.problem ?? null;
  const sample = listening.sampleDemo === true && !problem;
  const pillLabel = stopped
    ? spokenStoppedElapsed(elapsed, t)
    : problem
      ? spokenProblemElapsed(elapsed, t)
      : sample
        ? spokenSampleElapsed(elapsed, t)
        : spokenElapsed(elapsed, t);
  const pillClass = stopped
    ? `${styles.pill} ${styles.pillProblem} ${styles.pillStopped}`
    : problem
      ? `${styles.pill} ${styles.pillProblem}`
      : `${styles.pill}${sample ? ` ${styles.pillSample}` : ""}`;
  return (
    <>
      <span
        className={pillClass}
        role="timer"
        aria-label={pillLabel}
        data-testid="listening-pill"
        data-sample-demo={sample ? "true" : undefined}
        data-problem={problem ?? undefined}
        data-stopped={stopped ? "true" : undefined}
      >
        {stopped ? <PauseMark /> : problem ? <AlertMark /> : <SoundWaveMark animated />}
        {stopped ? (
          <span className={styles.pillWord} aria-hidden="true">
            {t.topBar.stoppedWord}
          </span>
        ) : problem ? (
          <span className={styles.pillWord} aria-hidden="true">
            {t.topBar.problemWord}
          </span>
        ) : sample ? (
          <>
            <span className={styles.pillSampleLong} aria-hidden="true">
              {t.topBar.sampleLong}
            </span>
            <span className={styles.pillSampleShort} aria-hidden="true">
              {t.topBar.sampleShort}
            </span>
          </>
        ) : (
          <span className={styles.pillWord} aria-hidden="true">
            {t.topBar.listeningWord}
          </span>
        )}
        <span aria-hidden="true">{formatElapsed(elapsed)}</span>
      </span>
      {/* Slice 47: always mounted, so a problem during Be careful or STOP (no card then) is
          announced once; empty otherwise. */}
      <p className="visually-hidden" role="status" data-testid="listening-problem-status">
        {listening.problemAnnouncement ?? ""}
      </p>
    </>
  );
}

/**
 * V4 call screen (issue 318): the top-bar pill is a still green dot and "Listening" — no
 * sound bars, no animation, no timer (the timer lives in the bottom bar). While stopped it
 * reads "Stopped listening" with a square mark. Issue 435: whenever the app isn't hearing the
 * call it reads "Not listening", at every level.
 */
/** Issue 435: the ink "!" in a ring that takes the green dot's place. */
export function NotHearingMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true" focusable="false">
      <circle cx="10" cy="10" r="8.5" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 1.5 }} />
      <path d="M10 5.5v5M10 14.2v.1" strokeWidth="2.6" />
    </svg>
  );
}

export function V4ListeningPill() {
  const t = useT();
  const listening = useSyncExternalStore(listeningBarStore.subscribe, listeningBarStore.get, () => null);
  if (!listening) return null;
  const notHearing = listening.notHearing === true;
  const stopped = listening.stopped === true && !notHearing;
  return (
    <>
      <span
        className="v4-pill"
        data-testid="listening-pill"
        data-sample-demo={listening.sampleDemo === true ? "true" : undefined}
        data-problem={listening.problem ?? undefined}
        data-stopped={listening.stopped === true ? "true" : undefined}
        data-not-hearing={notHearing ? "true" : undefined}
      >
        {notHearing ? <NotHearingMark className="v4-pill-mark" /> : <span className="v4-pill-dot" aria-hidden="true" />}
        <span>{notHearing ? t.listening.v4.notListening : stopped ? t.listening.v4.stopped : t.listening.listening}</span>
      </span>
      {/* Always mounted while listening, so a problem that starts during Be careful or STOP
          (no card then) is announced once; empty otherwise (same rule as the V3 pill). */}
      <p className="visually-hidden" role="status" data-testid="listening-problem-status">
        {listening.problemAnnouncement ?? ""}
      </p>
    </>
  );
}

export function TopBar({ variant }: TopBarProps = {}) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  // Before the first visit is done, "My calls" would only bounce back to
  // Welcome through the first-visit gate — a dead control. So the button shows
  // only once it works (packet §4.1 gives it to Welcome in edit mode). null =
  // not read yet; the left side stays empty for that frame rather than flash
  // the wrong variant.
  const [firstVisitDone, setFirstVisitDone] = useState<boolean | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const brandTextRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setFirstVisitDone(isFirstVisitDone());
  }, [pathname]);

  // My calls lives at "/my-calls"; "/" is the front page. Returning visitors see the
  // "My calls" button on the front page; first-time visitors do not.
  const resolved: TopBarVariant | null =
    variant ??
    (pathname === "/my-calls" ? "home" : firstVisitDone === null ? null : firstVisitDone ? "back" : "home");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  // True once React has hydrated: tests wait on this before screenshotting (the browser's
  // caret hiding must not run on server HTML).
  const [hydrated, setHydrated] = useState(false);
  // Mic step back button: returning people with a saved call go back to My calls; everyone
  // else goes to the front page.
  const [hasSavedCall, setHasSavedCall] = useState(false);
  useEffect(() => {
    // Only the mic step needs this; never load the saved calls on other screens.
    if (pathname !== "/allow-microphone") return;
    let alive = true;
    void getAllCalls()
      .then((calls) => {
        if (alive) setHasSavedCall(calls.length > 0);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);
  useEffect(() => {
    setHydrated(true);
  }, []);

  // The inline head script already applied the stored settings before paint;
  // this brings the controls in line with them.
  useEffect(() => {
    const stored = readSettings();
    applySettings(stored);
    setSettings(stored);
  }, []);

  const update = useCallback((next: Settings) => {
    setSettings(next);
    writeSettings(next);
    // Mirror the two readability fields into IndexedDB for the stored data shape.
    void setStoredSettings(next).catch(() => {});
  }, []);

  // While listening (packet §3/§4.4): no "My calls" button (nobody leaves a call by
  // accident), and "Stop listening" before the readability controls on short screens.
  const listening = useSyncExternalStore(listeningBarStore.subscribe, listeningBarStore.get, () => null);
  // Issue 345: right after a sample ends, the saved call's back arrow goes
  // where the sample started.
  const sampleReturn = useSyncExternalStore(sampleReturnStore.subscribe, sampleReturnStore.get, () => null);
  const backHref = sampleReturn?.ended === true ? sampleReturn.href : "/my-calls";
  const backLabel = backHref === "/my-calls" ? t.topBar.backToMyCalls : t.help.backLabel;

  const inCall = listening !== null;

  // The app name hides, measured, when its words would come within 8px of the
  // first button: the one-row state is forced first, so the flag cannot stick
  // either way, and nothing is decided from a size list. The clipped words
  // stay the brand's accessible name; the mark and the buttons keep their size.
  useLayoutEffect(() => {
    const header = headerRef.current;
    const brand = brandRef.current;
    const words = brandTextRef.current;
    const right = rightRef.current;
    if (!header || !brand || !words || !right) return;
    const measure = () => {
      header.dataset.markOnly = "false";
      if (!brand.isConnected) return;
      const first = right.firstElementChild?.getBoundingClientRect();
      if (!first || first.width === 0) return;
      if (brand.getBoundingClientRect().width === 0) return;
      // The box can shrink while its one line runs on past it: measure the line, not the box.
      const end = words.getBoundingClientRect().left + words.scrollWidth;
      header.dataset.markOnly = first.left - end < 8 ? "true" : "false";
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(brand);
    ro.observe(right);
    const settings = new MutationObserver(measure);
    settings.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-text-step", "data-contrast", "lang"],
    });
    let dead = false;
    document.fonts?.ready.then(() => {
      if (!dead) measure();
    }).catch(() => {});
    window.addEventListener("resize", measure);
    return () => {
      dead = true;
      ro.disconnect();
      settings.disconnect();
      window.removeEventListener("resize", measure);
      delete header.dataset.markOnly;
    };
    // The bar is another element, or has other buttons, only when one of these changes.
  }, [pathname, resolved, firstVisitDone, inCall]);

  if (listening) {
    const problem = listening.problem ?? null;
    const connecting = listening.connecting === true;
    const connectFailed = listening.connectFailed === true;
    return (
      <header className={`${styles.bar} ${styles.barListening}`} data-testid="top-bar" data-hydrated={hydrated ? "true" : undefined} data-problem={problem ?? undefined}>
        <div className={styles.left}>
          {/* The pill lives in the bottom bar while listening (including STOP); the top bar
              carries it only when the bottom bar is not shown (short screens). While connecting
              the top bar carries "Connecting…" instead of a timer, and Cancel instead of Stop.
              When initial connect fails, nothing shows here so the problem card is the only message. */}
          {!connectFailed ? (
            connecting ? (
              /* Issue 382 (designer, 2026-12-26): reconnecting with a restored warning, the pill says "Not listening". */
              listening.notHearing === true ? (
                <V4ListeningPill />
              ) : (
                <span className={styles.connecting} data-testid="top-connecting">
                  {t.listening.connecting.line}
                </span>
              )
            ) : (
              <V4ListeningPill />
            )
          ) : listening.notHearing === true ? (
            /* Issue 382: after a failed reconnect with a restored warning, the pill stays "Not listening". */
            <V4ListeningPill />
          ) : null}
        </div>
        <div className={styles.right}>
          {/* Issue 382 (PM, 2026-12-26): with a restored warning, Cancel stays out of the top bar
              (it crowded the pill and buzz); "I hung up" ends the call, and Be careful's Stop
              takes Cancel's place on short screens. */}
          {connectFailed && listening.notHearing !== true ? null : connecting && !listening.bottomStop && listening.notHearing !== true ? (
            <button
              type="button"
              className={styles.stop}
              onClick={listening.onCancel}
              data-testid="cancel-connecting"
              autoFocus
            >
              {t.listening.connecting.cancel}
            </button>
          ) : !listening.stopShowing && !listening.bottomStop && !listening.stopped ? (
            <button
              type="button"
              className={styles.stop}
              onClick={listening.onStop}
              disabled={listening.saving}
              data-testid="stop-listening"
            >
              {listening.saving ? t.topBar.saving : t.topBar.stopListening}
            </button>
          ) : null}
          {listening.stopShowing ? (
            <span className="v4-buzz" data-testid="buzz-indicator">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" focusable="false">
                <rect x="8" y="4" width="8" height="16" rx="2" />
                <path d="M4 9v6M20 9v6" />
              </svg>
              {t.listening.v4.stop.buzz}
            </span>
          ) : null}
          <TextControls settings={settings} onChange={update} />
        </div>
      </header>
    );
  }

  // Mic step (board Missing-C frame 10): round back button, "Step 1 of 2", then Help and Aa.
  if (pathname === "/allow-microphone") {
    return (
      <header className={styles.bar} data-testid="top-bar" data-hydrated={hydrated ? "true" : undefined}>
        <div className={styles.left}>
          <Link
            href={hasSavedCall ? "/my-calls" : "/"}
            className={styles.roundBack}
            aria-label={hasSavedCall ? t.topBar.backToMyCalls : t.help.backLabel}
            data-testid="top-bar-my-calls"
          >
            <span className={styles.roundBackFace} aria-hidden="true">
              ‹
            </span>
          </Link>
          <span className={styles.title} data-testid="top-bar-step-title">
            {t.allowMicrophone.step}
          </span>
        </div>
        <div className={styles.right}>
          <Link href="/help" className={styles.helpButton} aria-label={t.help.label} data-testid="top-bar-help">
            <span className={styles.helpCircle} aria-hidden="true">
              ?
            </span>
          </Link>
          <TextControls settings={settings} onChange={update} />
        </div>
      </header>
    );
  }

  // V3 sample call start: round back button, "Sample call" title, Help and Aa.
  if (pathname === "/demo") {
    return (
      <header
        className={styles.bar}
        data-testid="top-bar"
        data-hydrated={hydrated ? "true" : undefined}
      >
        <div className={styles.left}>
          <Link
            href="/"
            className={styles.roundBack}
            aria-label={t.help.backLabel}
            data-testid="top-bar-my-calls"
          >
            <span className={styles.roundBackFace} aria-hidden="true">
              ‹
            </span>
          </Link>
          <span className={styles.title} data-testid="top-bar-demo-title">
            {t.demo.barTitle}
          </span>
        </div>
        <div className={styles.right}>
          <Link href="/help" className={styles.helpButton} aria-label={t.help.label} data-testid="top-bar-help">
            <span className={styles.helpCircle} aria-hidden="true">
              ?
            </span>
          </Link>
          <TextControls settings={settings} onChange={update} />
        </div>
      </header>
    );
  }

  // Issue 282: the saved call screen keeps the bar height, with a round back button left and Aa right.
  if (pathname === "/call") {
    return (
      <header
        className={styles.bar}
        data-testid="top-bar"
        data-hydrated={hydrated ? "true" : undefined}
      >
        <div className={styles.left}>
          <Link
            href={backHref}
            className={styles.roundBack}
            aria-label={backLabel}
            data-testid="top-bar-my-calls"
          >
            <span className={styles.roundBackFace} aria-hidden="true">
              ‹
            </span>
          </Link>
        </div>
        <div className={styles.right}>
          <TextControls settings={settings} onChange={update} />
        </div>
      </header>
    );
  }

  // Granola home (issue 263, designer 18:51Z): no brand bar on My calls; only the round Aa
  // button floats top-right beside the screen's own round buttons.

  // Granola home (issue 263, designer 18:51Z): no brand bar on My calls; only the round "?"
  // and Aa buttons float top-right beside the screen's own buttons.
  const onMyCalls = pathname === "/my-calls" && firstVisitDone !== false;
  const onHelp = pathname === "/help";
  const goBackFromHelp = () => {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push(firstVisitDone ? "/my-calls" : "/");
  };
  return (
    <header
      className={onMyCalls ? `${styles.bar} ${styles.barMyCalls}` : onHelp ? `${styles.bar} ${styles.barHelp}` : styles.bar}
      data-testid="top-bar"
      data-hydrated={hydrated ? "true" : undefined}
      ref={headerRef}
    >
      <div className={styles.left}>
        {onHelp ? (
          <div className={styles.helpMobileLeft}>
            <button
              type="button"
              className={styles.helpBackButton}
              aria-label={t.help.backLabel}
              data-testid="help-back-button"
              onClick={goBackFromHelp}
            >
              <span className={styles.helpCircle} aria-hidden="true">
                ‹
              </span>
            </button>
            <span className={styles.helpBarTitle}>{t.help.label}</span>
          </div>
        ) : null}
        {/* Granola top bar: the wordmark (mark + name, Literata 400, 20px) on the left;
            My calls, "?" Help and Aa on the right. The words hide, measured, when
            they would come within 8px of the first button; the mark keeps its
            size and stays named. */}
        <div className={`${styles.brand} ${onHelp ? styles.brandWideOnly : ""}`} ref={brandRef} data-testid="top-bar-brand">
          <WordmarkMark />
          <div className={styles.brandText} ref={brandTextRef}>
            <span className={styles.title} data-testid="top-bar-title">
              {t.topBar.appName}
            </span>
          </div>
        </div>
      </div>
      <div className={styles.right} ref={rightRef}>
        {resolved === "back" ? (
          <Link href="/my-calls" className={`${styles.back} ${onHelp ? styles.backWideOnly : ""}`} data-testid="top-bar-my-calls">
            {t.topBar.myCalls}
          </Link>
        ) : null}
        {!onHelp ? (
          <Link href="/help" className={styles.helpButton} aria-label={t.help.label} data-testid="top-bar-help">
            <span className={styles.helpCircle} aria-hidden="true">
              ?
            </span>
          </Link>
        ) : null}
        <TextControls settings={settings} onChange={update} />
      </div>
    </header>
  );
}
