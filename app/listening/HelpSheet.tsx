"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreBelow } from "@/components/MoreBelow";
import { useT } from "@/lib/i18n/react";
import styles from "./HelpSheet.module.css";

/**
 * Issue 385 (designer ruling 2026-12-26): "If I can't hear the call" opens over the call
 * screen, so the microphone and checks keep running. The Display sheet's form: bottom sheet
 * under 700px, centred 480px panel from 700px, the same scrim, Escape or a scrim press closes
 * it, and focus returns to "More help". "Read all help" opens Help in a new tab. The parent
 * unmounts this sheet at once when Be careful or STOP arrives.
 *
 * Designer review of e7041eb (comment 8112351519): only while the sheet's content is taller
 * than the sheet, "Back to the call" is pinned at the bottom (12px above the sheet's bottom
 * edge plus the safe area), and the title, the steps and "Read all help" scroll above it with
 * the usual "More below" pill and white fade sitting 12px above the pinned button. Where
 * everything fits nothing changes: no pin line and no pill.
 */
export function HelpSheet({ onClose }: { onClose: () => void }) {
  const t = useT().listening.helpSheet;
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLSpanElement | null>(null);
  const backRef = useRef<HTMLButtonElement | null>(null);
  const pinnedRef = useRef(false);
  const restoreBackFocus = useRef(false);
  const [pinned, setPinned] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Pin "Back to the call" while the content is taller than the sheet. The two layouts have
  // the same total height (see HelpSheet.module.css), so this test gives the same answer in
  // either one and cannot flip back and forth.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => {
      const over = el.scrollHeight > el.clientHeight + 0.5;
      if (over === pinnedRef.current) return;
      // A flip moves Back between the flow and the pinned footer, which unmounts and mounts
      // it: remember whether it had focus so the new button gets it back after the flip.
      restoreBackFocus.current = document.activeElement === backRef.current;
      pinnedRef.current = over;
      setPinned(over);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    window.addEventListener("resize", check);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", check);
    };
  }, []);

  // After a flip, give focus back to the new Back button if the old one had it.
  useLayoutEffect(() => {
    if (!restoreBackFocus.current) return;
    restoreBackFocus.current = false;
    backRef.current?.focus();
  }, [pinned]);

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
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const back = (
    <button ref={backRef} type="button" className={`button button-primary ${styles.back}`} onClick={() => closeRef.current()}>
      {t.back}
    </button>
  );
  const readAll = (
    <a className={styles.readAll} href="/help" target="_blank" rel="noopener noreferrer">
      {t.readAll}
    </a>
  );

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
        data-pinned={pinned ? "true" : "false"}
      >
        <div className={styles.scrollWrap}>
          <div ref={scrollRef} className={styles.scroll} data-testid="help-scroll">
            <div className={styles.content}>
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
                {pinned ? null : back}
                {readAll}
              </div>
              <span ref={endRef} className={styles.end} aria-hidden="true" />
            </div>
          </div>
          {pinned ? <MoreBelow target={endRef} scroller={scrollRef} /> : null}
        </div>
        {pinned ? (
          <div className={styles.pin} data-testid="help-pin">
            {back}
          </div>
        ) : null}
      </div>
    </>
  );
  return typeof document === "undefined" ? null : createPortal(sheet, document.body);
}
