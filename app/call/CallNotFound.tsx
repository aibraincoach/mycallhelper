"use client";

import { useRef } from "react";
import { Button } from "@/components/v5/Button";
import { useT } from "@/lib/i18n/react";
import { MoreBelow } from "@/components/MoreBelow";
import { usePinnedDock } from "@/components/v5/usePinnedDock";
import styles from "../not-found.module.css";

/** A saved-call link opened on a device that does not have that call. */
export function CallNotFound() {
  const c = useT().callNotFound;
  const end = useRef<HTMLSpanElement>(null);
  const dock = usePinnedDock();
  return (
    <div className={styles.nfPage} data-testid="call-not-found" data-v5-screen="">
      <div className={styles.nfBand} data-testid="call-not-found-scroll" role="region" aria-label={c.title}>
        <h1>{c.title}</h1>
        <div className={styles.words} data-testid="call-not-found-words"><p>{c.text}</p></div>
        <div className={styles.nfActions} ref={dock} data-v5-page-dock="">
          <Button kind="main" href="/my-calls" data-testid="call-not-found-go">{c.goToMyCalls}</Button>
        </div>
        <span ref={end} className={styles.wordsEnd} aria-hidden="true" />
      </div>
      <MoreBelow target={end} dockRef={dock} />
    </div>
  );
}
