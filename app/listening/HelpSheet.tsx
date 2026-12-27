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
 * everything fits on an upright screen, nothing changes: no pin line and no pill.
 * In a window under 500px tall both actions sit in the pinned row.
 */
export function HelpSheet({ onClose }: { onClose: () => void }) {
  const t = useT().listening.helpSheet;
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLSpanElement | null>(null);
  const backRef = useRef<HTMLButtonElement | null>(null);
  const readRef = useRef<HTMLAnchorElement | null>(null);
  const layoutRef = useRef({ pinned: false, short: false });
  const restoreFocus = useRef<"back" | "read" | null>(null);
  const [{ pinned, short }, setLayout] = useState(layoutRef.current);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Pin "Back to the call" while the content is taller than the sheet. The two layouts have
  // the same total height (see HelpSheet.module.css), so this test gives the same answer in
  // either one and cannot flip back and forth.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const check = () => {
      const short = window.innerHeight < 500;
      const pinned = short || el.scrollHeight > el.clientHeight + 0.5;
      const previous = layoutRef.current;
      if (pinned === previous.pinned && short === previous.short) return;
      // Moving either control between the flow and footer remounts it. Keep its focus.
      restoreFocus.current = document.activeElement === backRef.current
        ? "back"
        : document.activeElement === readRef.current ? "read" : null;
      layoutRef.current = { pinned, short };
      setLayout(layoutRef.current);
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

  // After a flip, give focus back to the control that had it.
  useLayoutEffect(() => {
    const control = restoreFocus.current;
    restoreFocus.current = null;
    if (control === "back") backRef.current?.focus();
    if (control === "read") readRef.current?.focus();
  }, [pinned, short]);

  // In the short row the flex layout first settles the available room for both
  // actions. A balanced wrapped button can then hug its longest measured line.
  useLayoutEffect(() => {
    const button = backRef.current;
    const row = button?.parentElement;
    if (!short || !button || !row) return;
    const fit = () => {
      button.style.removeProperty("width");
      const range = document.createRange();
      range.selectNodeContents(button);
      const text = Math.max(0, ...[...range.getClientRects()].map((rect) => rect.width));
      const css = getComputedStyle(button);
      const width = Math.ceil(text + parseFloat(css.paddingLeft) + parseFloat(css.paddingRight)
        + parseFloat(css.borderLeftWidth) + parseFloat(css.borderRightWidth));
      if (text > 0 && width < button.getBoundingClientRect().width - 1) button.style.width = `${width}px`;
    };
    fit();
    const sizes = new ResizeObserver(fit);
    sizes.observe(row);
    const settings = new MutationObserver(fit);
    settings.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step", "data-contrast", "lang"] });
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      sizes.disconnect();
      settings.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
      button.style.removeProperty("width");
    };
  }, [short, t.back, t.readAll]);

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
    <a ref={readRef} className={styles.readAll} href="/help" target="_blank" rel="noopener noreferrer">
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
        data-short={short ? "true" : "false"}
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
              {short ? null : (
                <div className={styles.actions}>
                  {pinned ? null : back}
                  {readAll}
                </div>
              )}
              <span ref={endRef} className={styles.end} aria-hidden="true" />
            </div>
          </div>
          {pinned ? <MoreBelow target={endRef} scroller={scrollRef} /> : null}
        </div>
        {pinned ? (
          <div className={styles.pin} data-testid="help-pin">
            {back}
            {short ? readAll : null}
          </div>
        ) : null}
      </div>
    </>
  );
  return typeof document === "undefined" ? null : createPortal(sheet, document.body);
}
