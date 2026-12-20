"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { canListen, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { useT } from "@/lib/i18n/react";
import styles from "./welcome.module.css";

/** Below 600px the front page is one screen; the capture takes what is left under the privacy line. */
const PHONE_QUERY = "(max-width: 599.98px)";
/** The capture is hidden when less than this much room is left under the intro. */
const CAPTURE_MIN_HEIGHT = 160;

export function Onboarding() {
  const t = useT();
  const o = t.welcome.onboarding;
  const router = useRouter();
  const heroRef = useRef<HTMLDivElement>(null);
  const introRef = useRef<HTMLDivElement>(null);
  const [hideCapture, setHideCapture] = useState(false);

  useEffect(() => {
    const hero = heroRef.current;
    const intro = introRef.current;
    if (!hero || !intro) return;
    const measure = () => {
      if (!window.matchMedia(PHONE_QUERY).matches) {
        setHideCapture(false);
        return;
      }
      const gap = parseFloat(getComputedStyle(hero).rowGap || "0") || 0;
      const left = hero.clientHeight - intro.offsetHeight - gap;
      setHideCapture(left < CAPTURE_MIN_HEIGHT);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(hero);
    observer.observe(intro);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const startRealCall = async () => {
    markFirstVisitDone();
    if (!canListen()) {
      router.push("/problem?kind=e");
      return;
    }
    const permission = await microphonePermission();
    if (permission === "granted") {
      markStartIntent(); // issue 166: this press is the consent
      router.push("/listening");
      return;
    }
    router.push("/allow-microphone");
  };

  const rows = [
    { key: "speaker", title: o.rows.speaker.title, line: o.rows.speaker.line },
    { key: "notes", title: o.rows.notes.title, line: o.rows.notes.line },
    { key: "stop", title: o.rows.stop.title, line: o.rows.stop.line },
  ];

  const splitAt = o.subline.indexOf(". ");
  const sublineFirst = splitAt >= 0 ? o.subline.slice(0, splitAt + 1) : o.subline;
  const sublineRest = splitAt >= 0 ? o.subline.slice(splitAt + 1) : "";

  return (
    <section className={styles.onboarding} data-testid="welcome-onboarding">
      <div className={styles.hero} ref={heroRef}>
        <div className={styles.intro} ref={introRef}>
          <h1 className={styles.onboardingTitle}>{o.headline}</h1>
          <p className={styles.onboardingSubline} data-testid="onboarding-subline">
            <span className={styles.onboardingSublineFirst} data-testid="onboarding-subline-first">
              {sublineFirst}
            </span>
            {sublineRest ? (
              <span className={styles.onboardingSublineRest} data-testid="onboarding-subline-rest">
                {sublineRest}
              </span>
            ) : null}
          </p>
          <Link
            href="/demo"
            className={styles.onboardingButton}
            data-testid="welcome-try-sample"
            onClick={() => {
              markFirstVisitDone();
              primeDemoAudio();
            }}
          >
            {t.myCalls.trySample}
          </Link>
          <button
            type="button"
            className={styles.onboardingRealCall}
            data-testid="welcome-start-real-call"
            onClick={() => void startRealCall()}
          >
            {o.realCall}
          </button>
          <p className={styles.onboardingPrivacy}>{t.welcome.hero.privacy}</p>
        </div>

        <div
          className={`${styles.windowFrame} ${hideCapture ? styles.windowHidden : ""}`}
          data-testid="onboarding-capture"
          data-hidden={hideCapture ? "true" : "false"}
          aria-hidden="true"
        >
          <div className={styles.windowMask}>
            <img
              className={styles.windowImage}
              src="/mycallhelper/brand/onboarding-listening.png"
              alt=""
              width={390}
              height={784}
            />
          </div>
        </div>
      </div>

      <div className={styles.how}>
        <h2 className={styles.howHeading}>{o.howTitle}</h2>
        <ol className={styles.howRows}>
          {rows.map((row, index) => (
            <li key={row.key} className={styles.howRow} data-testid={`onboarding-row-${row.key}`}>
              <span className={styles.howNum} aria-hidden="true">
                {index + 1}
              </span>
              <div className={styles.howText}>
                <p className={styles.howRowTitle}>{row.title}</p>
                <p className={styles.howRowLine}>{row.line}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
