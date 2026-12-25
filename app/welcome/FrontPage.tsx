"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { useT } from "@/lib/i18n/react";
import styles from "./front.module.css";

/**
 * The front page at /. The product overview that lived on antiscamtools.tech until it was taken
 * down on 2026-12-21 (that repo's tag backup-pre-takedown-2026-12-21T0125), carried over with
 * its design and its words unchanged. Owner order 2026-12-21: nobody changes this wording
 * without a later written order from the owner that they can point to.
 *
 * Only two things differ from the old page: the app's own top bar replaces the Anti-Scam Tools
 * bar, and the "Why it matters" numbers (each with its source) are new.
 */
/** Issue 430 (designer ruling): numbers never break inside. Words with a digit
    ride in a nowrap span; two numeric-ish words in a row join with a no-break
    space ("2 210" stays one number). Words around them wrap as usual. */
/** Issue 430 (designer ruling): a visible web address may break after a dot or
    slash. The <wbr> marks the spot; overflow-wrap keeps working as fallback. */
function breakableAddress(text: string) {
  const out: ReactNode[] = [];
  text.split(/([./]+)/).forEach((part, i) => {
    if (!part) return;
    out.push(<span key={i}>{part}</span>);
    if (/^[./]+$/.test(part)) out.push(<wbr key={`w${i}`} />);
  });
  return out;
}

const NUMISH = /[0-9$€£¥%]/;
function unbrokenNumbers(text: string) {
  const tokens = text.split(/\s+/);
  const out: ReactNode[] = [];
  tokens.forEach((tok, i) => {
    if (i > 0) out.push(NUMISH.test(tokens[i - 1]) && NUMISH.test(tok) ? "\u00A0" : " ");
    out.push(/\d/.test(tok) ? <span key={i} className={styles.nw}>{tok}</span> : tok);
  });
  return out;
}

export function FrontPage() {
  const t = useT();
  const f = t.welcome.front;
  const n = t.privacyNotice;
  const m = f.mock;
  const stats = [f.stats.fbi, f.stats.ftcTotal, f.stats.ftcPhone, f.stats.cafc];

  const toSample = () => {
    markFirstVisitDone();
    primeDemoAudio();
    rememberSampleStart(window.location.pathname);
  };
  const toApp = () => markFirstVisitDone();

  return (
    <div className={styles.front} data-testid="front-page">
      <section className={styles.hero} aria-labelledby="hero-title">
        <div className={styles.heroText}>
          <p className={styles.tag}>
            <span className={styles.tagFree}>{f.tagFree}</span> {f.tag}
          </p>
          <h1 id="hero-title" className={styles.h1}>
            {f.title}
          </h1>
          <p className={styles.lede}>{f.lede}</p>
          <div className={styles.actions}>
            <Link href="/demo" className={styles.primary} data-testid="welcome-try-sample" onClick={toSample}>
              {f.trySample}
            </Link>
            <Link href="/my-calls" className={styles.secondary} data-testid="front-open-app" onClick={toApp}>
              {f.open}
            </Link>
          </div>
          <p className={styles.privacyLine}>{f.privacyLine}</p>
        </div>

        <div className={styles.heroArt}>
          <div className={styles.scenePanel}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a static hand-drawn SVG */}
            <img className={styles.scene} src="/front/scene.svg" alt={f.sceneAlt} width={360} height={240} />
          </div>
          <div className={styles.mockups} aria-hidden="true">
            <div className={styles.mockWindow}>
              <div className={styles.mockTop}>
                <span className={styles.pill}>
                  <span className={styles.wave}>
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  {m.listening}
                </span>
                <span className={`${styles.chip} ${styles.chipOk}`}>{m.ok}</span>
              </div>
              <div className={styles.seg}>
                <span className={styles.segOn}>{m.notesTab}</span>
                <span>{m.everythingTab}</span>
              </div>
              <ul className={styles.mockNotes}>
                <li>
                  <span className={styles.time}>4:01</span> {m.n1}
                </li>
                <li>
                  <span className={styles.time}>4:05</span> {m.n2}
                </li>
                <li>
                  <span className={styles.time}>4:09</span> {m.n3}
                </li>
                <li className={styles.noteNew}>
                  <span className={styles.time}>4:12</span> {m.n4}
                </li>
              </ul>
            </div>
            <div className={styles.mockStop}>
              <p className={styles.stopWord}>{m.stopWord}</p>
              <p className={styles.stopHang}>{m.stopHang}</p>
              <p className={styles.stopWhy}>{m.stopWhy}</p>
              <p className={styles.stopCall}>{m.stopCall}</p>
            </div>
          </div>
        </div>
      </section>

      <section className={styles.section} id="mch" aria-labelledby="mch-title" data-testid="front-tool">
        <p className={styles.label}>{f.toolLabel}</p>
        <h2 id="mch-title" className={styles.h2}>
          {f.toolTitle}
        </h2>
        <p className={styles.sectionLede}>
          <b>{f.toolLedeBold}</b> {f.toolLede}
        </p>
        <ul className={styles.points}>
          <li>{f.points.free}</li>
          <li>{f.points.sent}</li>
          <li>{f.points.big}</li>
        </ul>
        <div className={styles.actions}>
          <Link href="/my-calls" className={styles.primary} onClick={toApp}>
            {f.open}
          </Link>
          <Link href="/demo" className={styles.secondary} onClick={toSample}>
            {f.trySampleFirst}
          </Link>
        </div>
      </section>

      <section className={styles.section} id="why" aria-labelledby="why-title" data-testid="front-why">
        <p className={styles.label}>{f.whyLabel}</p>
        <h2 id="why-title" className={styles.h2}>
          {f.whyTitle}
        </h2>
        <ul className={styles.stats}>
          {stats.map((stat) => (
            <li key={stat.href + stat.value} className={styles.stat} data-testid="front-stat">
              <p className={styles.statValue}>{unbrokenNumbers(stat.value)}</p>
              <p className={styles.statLabel}>{unbrokenNumbers(stat.label)}</p>
              <p className={styles.statSource}>
                {f.sourceLabel}{" "}
                <a href={stat.href} target="_blank" rel="noopener noreferrer">
                  {breakableAddress(stat.source)}
                </a>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.section} id="how" aria-labelledby="how-title" data-testid="front-how">
        <p className={styles.label}>{f.howLabel}</p>
        <h2 id="how-title" className={styles.h2}>
          {f.howTitle}
        </h2>
        <ol className={styles.steps}>
          <li>
            <span>{f.steps.speaker}</span>
          </li>
          <li>
            <span>
              {f.steps.pressBefore}
              <b>{f.steps.pressBold}</b>
              {f.steps.pressAfter}
            </span>
          </li>
          <li>
            <span>{f.steps.notes}</span>
          </li>
        </ol>
      </section>

      <section className={styles.section} id="privacy" aria-labelledby="privacy-title" data-testid="front-privacy">
        <p className={`${styles.label} ${styles.labelPeople}`}>{f.privacyLabel}</p>
        <h2 id="privacy-title" className={styles.h2}>
          {f.privacyTitle}
        </h2>
        <ul className={styles.points}>
          <li>{n.sent}</li>
          <li>{n.why}</li>
          <li>{f.privacy.saved}</li>
          <li>{f.privacy.mistakes}</li>
        </ul>
      </section>

      <footer className={styles.siteFooter} data-testid="front-lost-money">
        <div className={styles.wrap}>
          <h2 className={styles.footerH2}>{f.lostTitle}</h2>
          <p>{f.lostBody}</p>
          <ul className={styles.reportList}>
            <li>
              <strong>{f.us.label}</strong> {f.us.before}{" "}
              <a href="https://reportfraud.ftc.gov">{breakableAddress(f.us.link)}</a> {f.us.middle}{" "}
              <a href="tel:+18779083360" className={styles.nw}>
                {f.us.phone}
              </a>
              .
            </li>
            <li>
              <strong>{f.ca.label}</strong> {f.ca.before}{" "}
              <a href="tel:+18884958501" className={styles.nw}>
                {f.ca.phone}
              </a>
              .
            </li>
          </ul>
        </div>
      </footer>
    </div>
  );
}
