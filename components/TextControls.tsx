"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./TextControls.module.css";
import { LAST_TEXT_STEP, type Settings } from "@/lib/settings";

type TextControlsProps = {
  settings: Settings;
  onChange: (next: Settings) => void;
};

const PANEL_ID = "readability-controls";

// Slice 41 step 1 (S3): one "Aa" button at every width opens a small sheet with
// the three readability controls (same controls, same storage as before). Its
// accessible name says what it does. Escape, or a press outside, closes it.
export function TextControls({ settings, onChange }: TextControlsProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Escape from inside the sheet puts focus back on "Aa", so it doesn't land on a
      // hidden control or on the page (PR 151 review). A press outside leaves focus alone.
      const fromInside = rootRef.current?.contains(document.activeElement) ?? false;
      setOpen(false);
      if (fromInside) triggerRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const atSmallest = settings.textStep <= 0;
  const atLargest = settings.textStep >= LAST_TEXT_STEP;

  return (
    <div className={styles.controls} ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        aria-label="Text size and contrast"
        data-testid="text-size-trigger"
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.triggerAa} aria-hidden="true">
          Aa
        </span>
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
          // Slice 25 (issue 104): a switch named "High contrast"; its state is aria-checked.
          role="switch"
          aria-checked={settings.contrast === "high"}
          aria-label="High contrast"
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
