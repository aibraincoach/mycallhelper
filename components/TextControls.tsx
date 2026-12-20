"use client";

import { useEffect, useId, useRef, useState } from "react";
import styles from "./TextControls.module.css";
import { LAST_TEXT_STEP, type Settings } from "@/lib/settings";
import { useLangChoice, useT } from "@/lib/i18n/react";
import { isLang, LANG_NAMES, type Lang } from "@/lib/i18n";

const LANG_SELECT_ID = "language-select";

/**
 * Slice 49 (issue 14): the Language row. It lists only the offered languages
 * (English plus each fully reviewed one), each in its own name, plus the one
 * showing now (a ?lang= review preview). With one language it is not shown.
 */
function LanguageRow() {
  const t = useT();
  const { lang, offered, setLang } = useLangChoice();
  const choices: Lang[] = offered.includes(lang) ? [...offered] : [...offered, lang];
  if (choices.length < 2) return null;
  return (
    <label className={styles.languageRow} htmlFor={LANG_SELECT_ID} data-testid="language-row">
      <span className={styles.rowLabel}>{t.textControls.language}</span>
      <select
        id={LANG_SELECT_ID}
        className={styles.languageSelect}
        value={lang}
        onChange={(event) => {
          if (isLang(event.target.value)) setLang(event.target.value);
        }}
      >
        {choices.map((code) => (
          <option key={code} value={code} lang={code}>
            {LANG_NAMES[code]}
          </option>
        ))}
      </select>
    </label>
  );
}

type TextControlsProps = {
  settings: Settings;
  onChange: (next: Settings) => void;
};

const PANEL_ID = "readability-controls";

// Slice 41 step 1 (S3), Granola 18:51Z–02:55Z: one "Aa" button at every width opens the
// Display sheet: text size (− / + round 44px buttons), high contrast switch, language.
// Escape, or a press outside, closes it.
export function TextControls({ settings, onChange }: TextControlsProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const textSizeLabelId = useId();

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
        aria-label={t.textControls.triggerLabel}
        data-testid="text-size-trigger"
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.triggerAa} aria-hidden="true">
          {t.textControls.aa}
        </span>
      </button>

      {open ? (
        <div
          className={styles.backdrop}
          aria-hidden="true"
          data-testid="display-backdrop"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <div
        id={PANEL_ID}
        className={styles.sheet}
        data-open={open ? "true" : "false"}
        data-testid="readability-controls"
      >
        <span className={styles.grab} aria-hidden="true" />
        <p className={styles.sheetTitle}>{t.textControls.display}</p>

        <div className={styles.row}>
          <span className={styles.rowLabel} id={textSizeLabelId}>
            {t.textControls.textSize}
          </span>
          <div className={styles.stepButtons} role="group" aria-labelledby={textSizeLabelId}>
            <button
              type="button"
              className={styles.round}
              disabled={atSmallest}
              aria-label={atSmallest ? t.textControls.smallest : t.textControls.smaller}
              onClick={() => onChange({ ...settings, textStep: Math.max(0, settings.textStep - 1) })}
            >
              <span aria-hidden="true">−</span>
            </button>
            <button
              type="button"
              className={styles.round}
              disabled={atLargest}
              aria-label={atLargest ? t.textControls.biggest : t.textControls.bigger}
              onClick={() =>
                onChange({ ...settings, textStep: Math.min(LAST_TEXT_STEP, settings.textStep + 1) })
              }
            >
              <span aria-hidden="true">+</span>
            </button>
          </div>
        </div>

        <div className={styles.row}>
          <span className={styles.rowLabel}>{t.textControls.highContrastLabel}</span>
          <button
            type="button"
            className={styles.switch}
            // Slice 25 (issue 104): a switch named "High contrast"; its state is aria-checked.
            role="switch"
            aria-checked={settings.contrast === "high"}
            aria-label={t.textControls.highContrastLabel}
            data-testid="high-contrast-switch"
            onClick={() =>
              onChange({
                ...settings,
                contrast: settings.contrast === "high" ? "normal" : "high",
              })
            }
          >
            <span className={styles.switchTrack} aria-hidden="true">
              <span className={styles.switchThumb} />
            </span>
          </button>
        </div>

        <LanguageRow />
      </div>
    </div>
  );
}
