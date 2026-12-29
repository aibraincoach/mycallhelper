"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/v5/Button";
import { useT } from "@/lib/i18n/react";
import styles from "./HelpSheet.module.css";

/** Help can be read or the current recovery action retried without ending the call. */
export function HelpSheet({ onClose, recovery }: { onClose: () => void; recovery?: { busy: boolean; onTryAgain: () => void } }) {
  const t = useT();
  const words = t.listening.helpSheet;
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const update = () => setMore(scroll.scrollTop + scroll.clientHeight < scroll.scrollHeight - 2);
    update();
    const resize = new ResizeObserver(update);
    resize.observe(scroll);
    if (scroll.firstElementChild) resize.observe(scroll.firstElementChild);
    scroll.addEventListener("scroll", update, { passive: true });
    return () => { resize.disconnect(); scroll.removeEventListener("scroll", update); };
  }, []);
  useEffect(() => {
    titleRef.current?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab" || !sheetRef.current) return;
      const controls = Array.from(sheetRef.current.querySelectorAll<HTMLElement>('button, a[href]')).filter(element => element.getClientRects().length);
      const first = controls[0];
      const last = controls[controls.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const onControl = active !== null && controls.includes(active);
      if (!event.shiftKey && active === titleRef.current) {
        const action = sheetRef.current.querySelector<HTMLButtonElement>(`[data-testid="help-pin"] button`);
        if (action) { event.preventDefault(); action.focus(); return; }
      }
      if (event.shiftKey && (active === first || !onControl)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (active === last || !onControl)) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", handle);
    return () => document.removeEventListener("keydown", handle);
  }, []);
  const sheet = (
    <>
      <div className={styles.backdrop} aria-hidden="true" data-testid="help-backdrop" onClick={() => closeRef.current()} />
      <div ref={sheetRef} className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid="listening-help-sheet">
        <div ref={scrollRef} className={styles.scroll} data-testid="help-scroll">
          <div className={styles.content}>
            <h2 id={titleId} ref={titleRef} tabIndex={-1}>{words.title}</h2>
            <ol>{words.steps.map(step => <li key={step}>{step}</li>)}</ol>
            <a className={styles.readAll} href="/help" target="_blank" rel="noopener noreferrer">{words.readAll}</a>
          </div>
        </div>
        {more && <div className={styles.more}><button type="button" className="v5-more-below" onClick={() => scrollRef.current?.scrollBy({ top: Math.max(48, scrollRef.current.clientHeight - 40) })}>{t.pageScroll.moreBelow} ↓</button></div>}
        <div className={styles.actions} data-testid="help-pin">
          {recovery && <Button kind="main" onClick={recovery.onTryAgain} busyLabel={recovery.busy ? t.problems.tryingAgain : undefined} data-testid="help-try-again">{t.problems.tryAgain}</Button>}
          <Button kind={recovery ? "plain" : "main"} onClick={() => closeRef.current()}>{words.back}</Button>
        </div>
      </div>
    </>
  );
  return typeof document === "undefined" ? null : createPortal(sheet, document.body);
}
