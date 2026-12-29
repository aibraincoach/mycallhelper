"use client";

import { useRef } from "react";
import { useT } from "@/lib/i18n/react";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { MoreBelow } from "@/components/MoreBelow";
import { Button } from "@/components/v5/Button";
import { usePinnedDock } from "@/components/v5/usePinnedDock";
import styles from "./not-found.module.css";

export function NotFound() {
  const t = useT();
  const end = useRef<HTMLSpanElement>(null);
  const dock = usePinnedDock();
  return <div className={styles.nfPage} data-v5-screen="" data-testid="not-found">
    <h1>{t.notFound.title}</h1>
    <p>{t.notFound.line}</p>
    <section className={styles.nfBand} data-testid="not-found-band">
      <p data-testid="not-found-band-title">{t.notFound.bandTitle}</p>
      <div className={styles.nfActions} ref={dock} data-v5-page-dock="">
        <Button kind="main" href="/my-calls" data-testid="not-found-go">{t.callNotFound.goToMyCalls}</Button>
        <Button kind="plain" href="/demo" data-testid="not-found-sample" onClick={() => { primeDemoAudio(); rememberSampleStart(window.location.pathname); }}>{t.myCalls.trySample}</Button>
      </div>
      <span ref={end} className={styles.wordsEnd} aria-hidden="true" />
    </section>
    <MoreBelow target={end} dockRef={dock} v5 />
  </div>;
}
