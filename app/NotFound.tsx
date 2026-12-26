"use client";

import { useMemo, useRef } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n/react";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { MoreBelow } from "@/components/MoreBelow";
import styles from "./not-found.module.css";

/** Granola 404 (issue 282): the serif message and black pill, with the
    olive "Try a sample call" band 48px under the pill. Where hero plus band
    don't fit, the page scrolls and a More below pill leads to the end of the
    box; it waits while it would cover either link. */
export function NotFound() {
  const t = useT();
  const goRef = useRef<HTMLAnchorElement>(null);
  const sampleRef = useRef<HTMLAnchorElement>(null);
  const bandEndRef = useRef<HTMLSpanElement>(null);
  // Stable, so MoreBelow's avoid effect doesn't re-subscribe.
  const avoid = useMemo(() => [goRef, sampleRef], []);
  return (
    <div className={styles.nfPage} data-testid="not-found">
      <section className={styles.nfHero}>
        <h1 className={styles.nfTitle}>{t.notFound.title}</h1>
        <p className={styles.nfLine}>{t.notFound.line}</p>
        <Link ref={goRef} href="/my-calls" className={styles.nfButton} data-testid="not-found-go">
          {t.callNotFound.goToMyCalls}
        </Link>
      </section>
      <section className={styles.nfBand} data-testid="not-found-band">
        <div className={styles.nfBandCard}>
          <p data-testid="not-found-band-title" className={styles.nfBandTitle}>{t.notFound.bandTitle}</p>
          <Link ref={sampleRef} href="/demo" className={styles.nfBandButton} data-testid="not-found-sample" onClick={() => {primeDemoAudio(); rememberSampleStart(window.location.pathname)}}>
            {t.myCalls.trySample}
          </Link>
        </div>
        <span ref={bandEndRef} className={styles.nfBandEnd} aria-hidden="true" />
      </section>
      <MoreBelow target={bandEndRef} avoid={avoid} />
    </div>
  );
}
