"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/v5/Button";
import { useT } from "@/lib/i18n/react";
import { MoreBelow } from "@/components/MoreBelow";
import { useBarFit } from "@/components/useBarFit";
import styles from "../not-found.module.css";

/** Issue 93: a call link opened on a device that doesn't have the call (or with no id).
    Issue 375: at large text the words scroll above the pinned bar, with the pill while
    any are hidden; the bar un-pins only where fewer than three lines would show above
    the pill (components/useBarFit.ts). */
export function CallNotFound() {
  const c = useT().callNotFound;
  const layoutRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wordsRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const flowEndRef = useRef<HTMLSpanElement>(null);
  const fit = useBarFit({ layout: layoutRef, scroller: scrollRef, words: wordsRef, pageDock: true }, []);
  // A tab stop only while the box scrolls itself; when everything fits, or the
  // page scrolls, it would do nothing. Kept while focused so focus is never lost.
  const [boxHeld, setBoxHeld] = useState(false);
  return (
    <div className={styles.wrap} data-testid="call-not-found" data-v5-screen="" ref={layoutRef}>
      <div
        className={styles.scroll}
        data-testid="call-not-found-scroll"
        ref={scrollRef}
        tabIndex={fit === "pinned" || fit === "split" || boxHeld ? 0 : undefined}
        onFocus={(e) => {
          if (e.target === e.currentTarget) setBoxHeld(true);
        }}
        onBlur={(e) => {
          if (e.target === e.currentTarget) setBoxHeld(false);
        }}
        role="region"
        aria-label={c.title}
      >
        <h1 className={styles.title}>{c.title}</h1>
        <div className={styles.words} data-testid="call-not-found-words" ref={wordsRef}>
          <p className={styles.text}>{c.text}</p>
        </div>
        <span ref={endRef} className={styles.wordsEnd} aria-hidden="true" />
      </div>
      {fit === "pinned" ? (
        <MoreBelow target={endRef} scroller={scrollRef} v5 />
      ) : null}
      <div className={styles.bar} ref={barRef} data-v5-page-dock="">
        <Button kind="main"
          href="/my-calls"
          data-testid="call-not-found-go"
        >
          {c.goToMyCalls}
        </Button>
      </div>
      {fit !== "pinned" ? <><span ref={flowEndRef} className={styles.wordsEnd} aria-hidden="true" /><MoreBelow target={flowEndRef} dockRef={barRef} v5 /></> : null}
    </div>
  );
}
