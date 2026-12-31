"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/v5/Button";
import { MoreBelow } from "@/components/MoreBelow";
import type { StartRefusal } from "@/lib/transcription/server-client";
import { startRefusalCopy } from "@/lib/listening/start-refusal-copy";
import { useT } from "@/lib/i18n/react";
import styles from "./HelpSheet.module.css";

/** Help can be read or the current recovery action retried without ending the call. */
export function HelpSheet({ onClose, recovery }: { onClose: () => void; recovery?: { busy: boolean; onTryAgain: () => void; refusal?: StartRefusal; refusalRestart?: boolean; practice?: boolean } }) {
  const t = useT();
  const words = t.listening.helpSheet;
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const endRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab" || !sheetRef.current) return;
      const controls = Array.from(sheetRef.current.querySelectorAll<HTMLElement>('button, a[href]')).filter(element => element.getClientRects().length && element.tabIndex >= 0);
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
            {recovery?.refusal && <p className={styles.refusal}>{recovery.refusal === "fault" && recovery.refusalRestart && !recovery.practice ? t.problems.d.text : startRefusalCopy(recovery.refusal, !!recovery.refusalRestart, !!recovery.practice).text}</p>}
            {!recovery?.refusal && <ol role="list">{words.steps.map((step, index) => <li key={step}><span aria-hidden="true">{index + 1}.</span><span>{step}</span></li>)}</ol>}
            <a className={styles.readAll} href="/help" target="_blank" rel="noopener noreferrer">{words.readAll}</a>
          </div>
          <span ref={endRef} className={styles.end} aria-hidden="true" />
        </div>
        <MoreBelow target={endRef} scroller={scrollRef} />
        <div className={styles.actions} data-testid="help-pin">
          {recovery && <Button kind="main" onClick={recovery.onTryAgain} busyLabel={recovery.busy ? t.problems.tryingAgain : undefined} data-testid="help-try-again">{t.problems.tryAgain}</Button>}
          <Button kind={recovery ? "plain" : "main"} onClick={() => closeRef.current()}>{words.back}</Button>
        </div>
      </div>
    </>
  );
  return typeof document === "undefined" ? null : createPortal(sheet, document.body);
}
