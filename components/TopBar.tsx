"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./TopBar.module.css";
import { TextControls } from "./TextControls";
import { setStoredSettings } from "@/lib/db";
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

export function TopBar() {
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
        <SoundWaveMark />
        <span className={styles.title} data-testid="top-bar-title">
          My Call Helper
        </span>
      </div>
      <TextControls settings={settings} onChange={update} />
    </header>
  );
}
