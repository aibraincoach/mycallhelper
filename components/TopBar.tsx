"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./TopBar.module.css";
import { TextControls } from "./TextControls";
import { setStoredSettings } from "@/lib/db";
import { isFirstVisitDone } from "@/lib/firstVisit";
import { formatElapsed, listeningBarStore, spokenElapsed, spokenSampleElapsed } from "@/lib/listening/top-bar-store";
import {
  DEFAULT_SETTINGS,
  applySettings,
  readSettings,
  writeSettings,
  type Settings,
} from "@/lib/settings";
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
 * Slice 28 (#60): the brand mark (design/brand/mch-mark.svg), a speech bubble
 * holding the sound wave. The tile behind it is the blue square; the bubble is
 * white and the wave is cut out in the tile's blue.
 */
function BrandMark({ size }: { size: number }) {
  return (
    <svg className={styles.mark} viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        d="M11 14.5a4.5 4.5 0 0 1 4.5-4.5h17a4.5 4.5 0 0 1 4.5 4.5v12a4.5 4.5 0 0 1-4.5 4.5H21l-6.5 6.2V31a4.5 4.5 0 0 1-3.5-4.4z"
        fill="currentColor"
      />
      <rect className={styles.markWave} x="18.2" y="17" width="3.2" height="7" rx="1.6" />
      <rect className={styles.markWave} x="22.4" y="14" width="3.2" height="13" rx="1.6" />
      <rect className={styles.markWave} x="26.6" y="17" width="3.2" height="7" rx="1.6" />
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

export function TopBar({ variant }: TopBarProps = {}) {
  const t = useT();
  const pathname = usePathname();
  // Before the first visit is done, "My calls" would only bounce back to
  // Welcome through the first-visit gate — a dead control. So the button shows
  // only once it works (packet §4.1 gives it to Welcome in edit mode). null =
  // not read yet; the left side stays empty for that frame rather than flash
  // the wrong variant.
  const [firstVisitDone, setFirstVisitDone] = useState<boolean | null>(null);
  useEffect(() => {
    setFirstVisitDone(isFirstVisitDone());
  }, [pathname]);

  // usePathname() excludes the basePath, so My calls is "/".
  const onWelcome = pathname === "/welcome";
  const resolved: TopBarVariant | null =
    variant ??
    (pathname === "/" ? "home" : firstVisitDone === null ? null : firstVisitDone ? "back" : "home");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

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

  // While listening (packet §3/§4.4): the listening pill on the left, no
  // "My calls" button (nobody leaves a call by accident), and "Stop
  // listening" before the readability controls.
  const listening = useSyncExternalStore(listeningBarStore.subscribe, listeningBarStore.get, () => null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!listening) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [listening]);

  if (listening) {
    const elapsed = now - listening.startedAt;
    const sample = listening.sampleDemo === true;
    const pillLabel = sample ? spokenSampleElapsed(elapsed, t) : spokenElapsed(elapsed, t);
    return (
      <header className={`${styles.bar} ${styles.barListening}`} data-testid="top-bar">
        <div className={styles.left}>
          <span
            className={`${styles.pill}${sample ? ` ${styles.pillSample}` : ""}`}
            role="timer"
            aria-label={pillLabel}
            data-testid="listening-pill"
            data-sample-demo={sample ? "true" : undefined}
          >
            <SoundWaveMark animated />
            {sample ? (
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
        </div>
        <div className={styles.right}>
          {listening.stopShowing ? null : (
            <button
              type="button"
              className={styles.stop}
              onClick={listening.onStop}
              disabled={listening.saving}
              data-testid="stop-listening"
            >
              {listening.saving ? t.topBar.saving : t.topBar.stopListening}
            </button>
          )}
          <TextControls settings={settings} onChange={update} />
        </div>
      </header>
    );
  }

  return (
    <header
      className={onWelcome ? `${styles.bar} ${styles.barWelcome}` : styles.bar}
      data-testid="top-bar"
    >
      <div className={styles.left}>
        {resolved === null ? null : resolved === "home" ? (
          <div className={styles.brand}>
            <div className={onWelcome ? styles.logoTileWelcome : styles.logoTile}>
              <BrandMark size={onWelcome ? 40 : 36} />
            </div>
            <div className={styles.brandText}>
              <span
                className={onWelcome ? styles.titleWelcome : styles.title}
                data-testid="top-bar-title"
              >
                {t.topBar.appName}
              </span>
              {onWelcome ? <span className={styles.subtitleWelcome}>{t.topBar.site}</span> : null}
            </div>
          </div>
        ) : (
          // Next applies basePath to "/" itself.
          <Link href="/" className={styles.back} data-testid="top-bar-my-calls">
            {t.topBar.myCalls}
          </Link>
        )}
      </div>
      <TextControls settings={settings} onChange={update} />
    </header>
  );
}
