"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/lib/i18n/react";
import styles from "./HelpSheet.module.css";

/**
 * Issue 385 (designer ruling 2026-12-26): "If I can't hear the call" opens over the call
 * screen, so the microphone and checks keep running. The Display sheet's form: bottom sheet
 * under 700px, centred 480px panel from 700px, the same scrim, Escape or a scrim press closes
 * it, and focus returns to "More help". "Read all help" opens Help in a new tab. The parent
 * unmounts this sheet at once when Be careful or STOP arrives.
 */
export function HelpSheet({ onClose }: { onClose: () => void }) {
  const t = useT().listening.helpSheet;
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    titleRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      // Tab stays inside the dialog (focus trap), like the Display sheet.
      const sheet = sheetRef.current;
      if (!sheet) return;
      const focusables = Array.from(
        sheet.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => el.getClientRects().length > 0);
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
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Portalled to <body>: the listening page sits inside the page-enter wrapper, whose
  // opacity animation makes its own stacking context, so a sheet drawn inside it would
  // paint under the sticky top bar (z-index 10) and the scrim would miss the top edge.
  const sheet = (
    <>
      <div className={styles.backdrop} aria-hidden="true" data-testid="help-backdrop" onClick={() => closeRef.current()} />
      <div
        ref={sheetRef}
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="listening-help-sheet"
      >
        <span className={styles.grab} aria-hidden="true" />
        <div className={styles.head}>
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className={styles.title}>
            {t.title}
          </h2>
        </div>
        <ol className={styles.steps}>
          {t.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <div className={styles.actions}>
          <button type="button" className={`button button-primary ${styles.back}`} onClick={() => closeRef.current()}>
            {t.back}
          </button>
          <a className={styles.readAll} href="/help" target="_blank" rel="noopener noreferrer">
            {t.readAll}
          </a>
        </div>
      </div>
    </>
  );
  return typeof document === "undefined" ? null : createPortal(sheet, document.body);
}
