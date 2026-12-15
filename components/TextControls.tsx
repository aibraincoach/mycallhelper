"use client";

import { useEffect, useState } from "react";
import styles from "./TextControls.module.css";
import { LAST_TEXT_STEP, type Settings } from "@/lib/settings";

type TextControlsProps = {
  settings: Settings;
  onChange: (next: Settings) => void;
};

const PANEL_ID = "readability-controls";

export function TextControls({ settings, onChange }: TextControlsProps) {
  const [open, setOpen] = useState(false);
  const [narrow, setNarrow] = useState(false);

  // Under 500px the fold button is the icon "Aa", whose accessible name has to
  // say what it does. The visible label and the folding itself are pure CSS.
  useEffect(() => {
    const media = window.matchMedia("(max-width: 499.98px)");
    const sync = () => setNarrow(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  // The panel is only ever open in the folded layout: close it on Escape and
  // whenever the wide layout comes back.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const wide = window.matchMedia("(min-width: 1000px)");
    const onWide = () => {
      if (wide.matches) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    wide.addEventListener("change", onWide);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  const atSmallest = settings.textStep <= 0;
  const atLargest = settings.textStep >= LAST_TEXT_STEP;

  return (
    <div className={styles.controls}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        aria-label={narrow ? "Text size and contrast" : undefined}
        data-testid="text-size-trigger"
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.triggerAa} aria-hidden="true">
          Aa
        </span>
        <span className={styles.triggerLabel}>Text size</span>
      </button>

      <div
        id={PANEL_ID}
        className={styles.group}
        data-open={open ? "true" : "false"}
        data-testid="readability-controls"
      >
        <button
          type="button"
          className={styles.control}
          disabled={atSmallest}
          onClick={() => onChange({ ...settings, textStep: Math.max(0, settings.textStep - 1) })}
        >
          {atSmallest ? "Smallest text" : "Smaller text"}
        </button>
        <button
          type="button"
          className={styles.control}
          disabled={atLargest}
          onClick={() =>
            onChange({ ...settings, textStep: Math.min(LAST_TEXT_STEP, settings.textStep + 1) })
          }
        >
          {atLargest ? "Biggest text" : "Bigger text"}
        </button>
        <button
          type="button"
          className={styles.control}
          aria-pressed={settings.contrast === "high"}
          onClick={() =>
            onChange({
              ...settings,
              contrast: settings.contrast === "high" ? "normal" : "high",
            })
          }
        >
          High contrast: {settings.contrast === "high" ? "On" : "Off"}
        </button>
      </div>
    </div>
  );
}
