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
    box, never over either link. */
export function NotFound() {
  const t = useT();
  const goRef = useRef<HTMLAnchorElement>(null);
  const sampleRef = useRef<HTMLAnchorElement>(null);
  const bandEndRef = useRef<HTMLSpanElement>(null);
  const bandRef = useRef<HTMLElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  // Stable, so MoreBelow doesn't subscribe again.
  const buttons = useMemo(() => [goRef, sampleRef], []);
  const panel = useMemo<[typeof bandRef, typeof cardRef]>(() => [bandRef, cardRef], []);
  return (
    <div className={styles.nfPage} data-testid="not-found">
      <section className={styles.nfHero}>
        <h1 className={styles.nfTitle}>{t.notFound.title}</h1>
        <p className={styles.nfLine}>{t.notFound.line}</p>
        <Link ref={goRef} href="/my-calls" className={styles.nfButton} data-testid="not-found-go">
          {t.callNotFound.goToMyCalls}
        </Link>
      </section>
      <section ref={bandRef} className={styles.nfBand} data-testid="not-found-band">
        <div ref={cardRef} className={styles.nfBandCard}>
          <p data-testid="not-found-band-title" className={styles.nfBandTitle}>{t.notFound.bandTitle}</p>
          <Link ref={sampleRef} href="/demo" className={styles.nfBandButton} data-testid="not-found-sample" onClick={() => {primeDemoAudio(); rememberSampleStart(window.location.pathname)}}>
            {t.myCalls.trySample}
          </Link>
        </div>
        <span ref={bandEndRef} className={styles.nfBandEnd} aria-hidden="true" />
      </section>
      <MoreBelow target={bandEndRef} buttons={buttons} panel={panel} />
    </div>
  );
}
