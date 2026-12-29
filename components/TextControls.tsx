"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import styles from "./TextControls.module.css";
import { MoreBelow } from "@/components/MoreBelow";
import { LAST_TEXT_STEP, TEXT_STEP_PERCENT, type Settings } from "@/lib/settings";
import { useLangChoice, useT } from "@/lib/i18n/react";
import { isLang, LANG_NAMES, type Lang } from "@/lib/i18n";
import { listeningBarStore } from "@/lib/listening/top-bar-store";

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
  // Item 8 (planner): fr/es stay un-offered until reviewed (issue 308); with English only the row
  // is hidden (no dead "English ›").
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
  v5?: boolean;
  compact?: boolean;
};

const PANEL_ID = "readability-controls";

const LEVEL_RANK = { ok: 0, careful: 1, stop: 2 } as const;

function barLevel(level: "ok" | "careful" | "stop" | undefined): keyof typeof LEVEL_RANK {
  return level === "careful" || level === "stop" ? level : "ok";
}

// Slice 41 step 1 (S3), Granola 18:51Z–02:55Z: one "Aa" button at every width opens the
// Display sheet: text size (− / + round 44px buttons), high contrast switch, language.
// Escape, the close button, or a press on the scrim closes it.
export function TextControls({ settings, onChange, v5 = false, compact = false }: TextControlsProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLParagraphElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLSpanElement | null>(null);
  const textSizeLabelId = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  // Same rule as the Help sheet: a rise to Be careful or STOP closes Display at
  // once. Focus is not sent back to Aa; the warning's own focus rule wins.
  // Opening Display by hand during a warning leaves it open until the person
  // closes it, or until the level rises again. The top-bar store carries the
  // level; no store (other pages) counts as ok. Layout effect: the sheet is
  // gone in the same paint as the warning.
  const bar = useSyncExternalStore(listeningBarStore.subscribe, listeningBarStore.get, () => null);
  const level = barLevel(bar?.level);
  const previousLevelRef = useRef(level);
  useLayoutEffect(() => {
    const previous = previousLevelRef.current;
    previousLevelRef.current = level;
    if (LEVEL_RANK[level] > LEVEL_RANK[previous]) setOpen(false);
  }, [level]);

  useEffect(() => {
    if (!open) return;
    titleRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      // While open, Tab stays inside the dialog (focus trap).
      if (event.key === "Tab") {
        const sheet = sheetRef.current;
        if (!sheet) return;
        const focusables = Array.from(
          sheet.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'),
        ).filter((el) => el.getClientRects().length > 0 && el.tabIndex !== -1);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        const inside = !!active && focusables.includes(active);
        if (event.shiftKey) {
          if (!inside || active === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!inside || active === last) {
          event.preventDefault();
          first.focus();
        }
        return;
      }
      if (event.key !== "Escape") return;
      // Display is the top sheet. Help, and any other Escape listener under it,
      // must not also close: capture runs first, then the event stops here.
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      // The sheet is a modal dialog; Escape always returns focus to "Aa"
      // (even when the focused − / + button disabled itself and focus fell to the page).
      close();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const atSmallest = settings.textStep <= 0;
  const atLargest = settings.textStep >= LAST_TEXT_STEP;

  // Portalled to <body>, like the help sheet: a sheet drawn inside the top bar
  // would sit in that bar's stacking context, and the scrim would miss the page.
  const layers = (
    <>
      {open ? (
        <div
          className={styles.backdrop}
          data-v5-legacy={v5 ? "" : undefined}
          aria-hidden="true"
          data-testid="display-backdrop"
          onClick={close}
        />
      ) : null}

      <div
        id={PANEL_ID}
        ref={sheetRef}
        className={styles.sheet}
        data-v5-legacy={v5 ? "" : undefined}
        data-open={open ? "true" : "false"}
        data-testid="readability-controls"
        role="dialog"
        aria-modal={open ? "true" : undefined}
        aria-label={t.textControls.display}
      >
        <div className={styles.scrollWrap}>
          <div ref={scrollRef} className={styles.scroll} data-testid="display-scroll">
            <div className={styles.content}>
              <span className={styles.grab} aria-hidden="true" />
              <div className={styles.sheetHead}>
                <p className={styles.sheetTitle} ref={titleRef} tabIndex={-1}>
                  {t.textControls.display}
                </p>
                <button
                  type="button"
                  className={styles.close}
                  aria-label={t.textControls.close}
                  data-testid="display-close"
                  onClick={close}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </div>

              <div className={styles.row} data-testid="display-row">
                <span className={styles.rowLabelCol}>
                  <span className={styles.rowLabel} id={textSizeLabelId}>
                    {t.textControls.textSize}
                  </span>
                  <span className={styles.rowValue} data-testid="text-size-value">
                    {TEXT_STEP_PERCENT[settings.textStep]}%
                  </span>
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

              <div className={styles.row} data-testid="display-row">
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
              <span ref={endRef} className={styles.end} aria-hidden="true" />
            </div>
          </div>
          {open ? <MoreBelow target={endRef} scroller={scrollRef} /> : null}
        </div>
      </div>
    </>
  );

  return (
    <div className={v5 ? styles.v5Controls : styles.controls} ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className={v5 ? styles.v5Trigger : styles.trigger}
        aria-expanded={open}
        aria-controls={PANEL_ID}
        aria-label={v5 ? t.textControls.textSize : t.textControls.triggerLabel}
        data-testid="text-size-trigger"
        data-compact={v5 && compact ? "true" : undefined}
        data-compact-label={v5 ? t.textControls.aa : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={v5 ? undefined : styles.triggerAa} aria-hidden="true">
          {v5 && !compact ? t.textControls.textSize : t.textControls.aa}
        </span>
      </button>

      {mounted ? createPortal(layers, document.body) : layers}
    </div>
  );
}
