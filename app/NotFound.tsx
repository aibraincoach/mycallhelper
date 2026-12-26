"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/react";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import styles from "./not-found.module.css";

/** Granola 404 (issue 282): the serif message and black pill in a full-height hero, with the
    olive "Try a sample call" band below the fold; this is the one page allowed to scroll. */
export function NotFound() {
  const t = useT();
  return (
    <div className={styles.nfPage} data-testid="not-found">
      <section className={styles.nfHero}>
        <h1 className={styles.nfTitle}>{t.notFound.title}</h1>
        <p className={styles.nfLine}>{t.notFound.line}</p>
        <Link href="/my-calls" className={styles.nfButton}>
          {t.callNotFound.goToMyCalls}
        </Link>
      </section>
      <section className={styles.nfBand} data-testid="not-found-band">
        <div className={styles.nfBandCard}>
          <p data-testid="not-found-band-title" className={styles.nfBandTitle}>{t.notFound.bandTitle}</p>
          <Link href="/demo" className={styles.nfBandButton} data-testid="not-found-sample" onClick={() => {primeDemoAudio(); rememberSampleStart(window.location.pathname)}}>
            {t.myCalls.trySample}
          </Link>
        </div>
      </section>
    </div>
  );
}
