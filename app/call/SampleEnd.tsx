"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { useT } from "@/lib/i18n/react";
import styles from "./sample-end.module.css";

/** The practice-call strip at the top of a sample call's saved screen. */
export function SampleEndStrip() {
  const t = useT();
  return (
    <p className={styles.strip} data-testid="sample-end-strip">
      {t.sampleEnd.practice}
    </p>
  );
}

/** Pinned bottom block: "Ready for a real call?", black pill Start listening, Not now link. */
export function SampleEndBar({ onStartListening }: { onStartListening: () => void }) {
  const t = useT();
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--sample-end-h", `${bar.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--sample-end-h");
    };
  }, []);

  return (
    <div className={styles.bar} data-testid="sample-end-bar" ref={barRef}>
      <div className={styles.barInner}>
        <p className={styles.ready}>{t.sampleEnd.ready}</p>
        <button type="button" className={styles.start} data-testid="sample-end-start" onClick={onStartListening}>
          {t.myCalls.startListening}
        </button>
        <Link href="/my-calls" className={styles.notNow} data-testid="sample-end-not-now" onClick={() => markFirstVisitDone()}>
          {t.sampleEnd.notNow}
        </Link>
      </div>
    </div>
  );
}
