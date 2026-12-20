"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { canListen, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { useT } from "@/lib/i18n/react";
import styles from "./welcome.module.css";

export function Onboarding() {
  const t = useT();
  const o = t.welcome.onboarding;
  const router = useRouter();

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

  return (
    <section className={styles.onboarding} data-testid="welcome-onboarding">
      <div className={styles.hero}>
        <div className={styles.intro}>
          <h1 className={styles.onboardingTitle}>{o.headline}</h1>
          <p className={styles.onboardingSubline}>{o.subline}</p>
          <p className={`${styles.onboardingSubline} ${styles.onboardingSublineShort}`}>{o.sublineShort}</p>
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

        <div className={styles.windowFrame} data-testid="onboarding-capture" aria-hidden="true">
          <img
            className={styles.windowImage}
            src="/mycallhelper/brand/onboarding-listening.png"
            alt=""
            width={390}
            height={784}
          />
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
