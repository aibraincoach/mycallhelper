"use client";

import Link from "next/link";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { useT } from "@/lib/i18n/react";
import styles from "./sample-end.module.css";

/**
 * V3 sample call end: green tick, Literata 40/56 "That was a practice call.", one line on
 * what happens on a real call, olive "Start on a real call", outline "Read the practice
 * notes" and the "Not now" link.
 */
export function PracticeEnd({
  onStartReal,
  onReadNotes,
}: {
  onStartReal: () => void;
  onReadNotes: () => void;
}) {
  const t = useT().sampleEnd;
  return (
    <div className={styles.practiceEnd} data-testid="sample-end">
      <span className={styles.tick} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5l4.5 4.5L19 7" />
        </svg>
      </span>
      <h1 className={styles.title}>{t.practice}</h1>
      <p className={styles.line}>{t.realLine}</p>
      <div className={styles.actions}>
        <button type="button" className={styles.start} data-testid="sample-end-start" onClick={onStartReal}>
          {t.startReal}
        </button>
        <button type="button" className={styles.readNotes} data-testid="sample-end-read-notes" onClick={onReadNotes}>
          {t.readNotes}
        </button>
        <Link href="/my-calls" className={styles.notNow} data-testid="sample-end-not-now" onClick={() => markFirstVisitDone()}>
          {t.notNow}
        </Link>
      </div>
    </div>
  );
}
