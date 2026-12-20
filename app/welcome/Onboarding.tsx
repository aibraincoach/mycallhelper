"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { canListen, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { useT } from "@/lib/i18n/react";
import styles from "./welcome.module.css";

function SpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z" />
      <path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
    </svg>
  );
}

function NotesIcon() {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <rect x="5" y="3.5" width="14" height="17" rx="2.5" />
      <path d="M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M8 3h8l5 5v8l-5 5H8l-5-5V8z" />
      <path d="M8 12h8" />
    </svg>
  );
}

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
    { key: "speaker", icon: <SpeakerIcon />, title: o.rows.speaker.title, line: o.rows.speaker.line },
    { key: "notes", icon: <NotesIcon />, title: o.rows.notes.title, line: o.rows.notes.line },
    { key: "stop", icon: <StopIcon />, title: o.rows.stop.title, line: o.rows.stop.line },
  ];

  return (
    <section className={styles.onboarding} data-testid="welcome-onboarding">
      <div className={styles.intro}>
        <h1 className={styles.onboardingTitle}>{o.headline}</h1>
        <p className={styles.onboardingSubline}>{o.subline}</p>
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
        <p className={styles.onboardingPrivacy}>{t.welcome.hero.privacy}</p>
        <button
          type="button"
          className={styles.onboardingRealCall}
          data-testid="welcome-start-real-call"
          onClick={() => void startRealCall()}
        >
          {o.realCall}
        </button>
      </div>

      <div className={styles.how}>
        <h2 className={styles.howHeading}>{o.howTitle}</h2>
        <ol className={styles.howRows}>
          {rows.map((row, index) => (
            <li key={row.key} className={styles.howRow} data-testid={`onboarding-row-${row.key}`}>
              <span className={styles.howNum} aria-hidden="true">
                {index + 1}
              </span>
              <span className={styles.howIcon} aria-hidden="true">
                {row.icon}
              </span>
              <div className={styles.howText}>
                <p className={styles.howRowTitle}>{row.title}</p>
                <p className={styles.howRowLine}>{row.line}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className={styles.visuals}>
        <div className={styles.sceneBlock}>
          <img className={styles.scene} src="/mycallhelper/brand/scene.svg" alt="" width={360} height={240} />
        </div>
        <div className={styles.shots} data-testid="onboarding-screens">
          <img
            className={`${styles.shot} ${styles.shotListening}`}
            src="/mycallhelper/brand/onboarding-listening.png"
            alt=""
            width={390}
            height={784}
          />
          <img
            className={styles.shot}
            src="/mycallhelper/brand/onboarding-stop.png"
            alt=""
            width={390}
            height={784}
          />
        </div>
      </div>
    </section>
  );
}
