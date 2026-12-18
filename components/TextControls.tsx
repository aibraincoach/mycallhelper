"use client";

import { useEffect, useState } from "react";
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
      <span className={styles.languageLabel}>{t.textControls.language}</span>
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

export function TextControls({ settings, onChange }: TextControlsProps) {
  const t = useT();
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
        aria-label={narrow ? t.textControls.triggerLabel : undefined}
        data-testid="text-size-trigger"
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.triggerAa} aria-hidden="true">
          {t.textControls.aa}
        </span>
        <span className={styles.triggerLabel}>{t.textControls.textSize}</span>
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
          {atSmallest ? t.textControls.smallest : t.textControls.smaller}
        </button>
        <button
          type="button"
          className={styles.control}
          disabled={atLargest}
          onClick={() =>
            onChange({ ...settings, textStep: Math.min(LAST_TEXT_STEP, settings.textStep + 1) })
          }
        >
          {atLargest ? t.textControls.biggest : t.textControls.bigger}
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
          {t.textControls.highContrast(settings.contrast === "high")}
        </button>
        <LanguageRow />
      </div>
    </div>
  );
}
