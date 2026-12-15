"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./TopBar.module.css";
import { TextControls } from "./TextControls";
import { setStoredSettings } from "@/lib/db";
import { isFirstVisitDone } from "@/lib/firstVisit";
import {
  DEFAULT_SETTINGS,
  applySettings,
  readSettings,
  writeSettings,
  type Settings,
} from "@/lib/settings";

function SoundWaveMark() {
  return (
    <svg
      className={styles.logo}
      viewBox="0 0 28 24"
      width="28"
      height="24"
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

  return (
    <header className={styles.bar} data-testid="top-bar">
      <div className={styles.left}>
        {resolved === null ? null : resolved === "home" ? (
          <>
            <SoundWaveMark />
            <span className={styles.title} data-testid="top-bar-title">
              My Call Helper
            </span>
          </>
        ) : (
          // Next applies basePath to "/" itself.
          <Link href="/" className={styles.back} data-testid="top-bar-my-calls">
            My calls
          </Link>
        )}
      </div>
      <TextControls settings={settings} onChange={update} />
    </header>
  );
}
