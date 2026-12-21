"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { canListen, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { useT } from "@/lib/i18n/react";
import styles from "./welcome.module.css";

const SCENE_NOTES = [
  { time: "0:06", text: "Dr. Patel's office calling about Thursday's visit." },
  { time: "0:17", text: "Appointment moved to 2:30 PM at Elm Street." },
  { time: "0:30", text: "Bring your medicine list and insurance card." },
] as const;

function HillsideScene() {
  return (
    <svg
      className={styles.sceneSvg}
      viewBox="0 0 800 600"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="front-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-scene-sky-top)" />
          <stop offset="55%" stopColor="var(--color-scene-sky-mid)" />
          <stop offset="100%" stopColor="var(--color-scene-sky-bot)" />
        </linearGradient>
      </defs>
      <rect width="800" height="600" fill="url(#front-sky)" />
      <circle cx="620" cy="138" r="56" fill="var(--color-scene-sun)" opacity="0.85" />
      <path
        d="M0 326 C150 284, 310 302, 470 338 C600 366, 705 322, 800 308 L800 600 L0 600 Z"
        fill="var(--color-scene-hill-1)"
      />
      <path
        d="M0 388 C165 344, 335 376, 515 398 C640 412, 725 384, 800 368 L800 600 L0 600 Z"
        fill="var(--color-scene-hill-2)"
      />
      <path
        d="M0 456 C180 416, 360 448, 550 470 C670 484, 745 452, 800 440 L800 600 L0 600 Z"
        fill="var(--color-scene-hill-3)"
      />
      <path
        d="M0 526 C195 488, 415 516, 610 538 C705 548, 760 524, 800 516 L800 600 L0 600 Z"
        fill="var(--color-scene-hill-4)"
      />
      <g fill="var(--color-scene-tree)" opacity="0.9">
        <ellipse cx="92" cy="364" rx="18" ry="28" />
        <ellipse cx="118" cy="376" rx="14" ry="22" />
        <ellipse cx="146" cy="422" rx="16" ry="26" />
        <ellipse cx="708" cy="382" rx="18" ry="30" />
        <ellipse cx="742" cy="396" rx="14" ry="24" />
        <ellipse cx="766" cy="444" rx="16" ry="26" />
      </g>
    </svg>
  );
}

function GreenBars() {
  return (
    <svg className={styles.winBars} viewBox="0 0 24 20" width="16" height="14" aria-hidden="true" focusable="false">
      <rect x="1" y="7" width="3" height="6" rx="1.5" fill="currentColor" />
      <rect x="6" y="4" width="3" height="12" rx="1.5" fill="currentColor" />
      <rect x="11" y="1" width="3" height="18" rx="1.5" fill="currentColor" />
      <rect x="16" y="4" width="3" height="12" rx="1.5" fill="currentColor" />
      <rect x="21" y="7" width="3" height="6" rx="1.5" fill="currentColor" />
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
    { key: "speaker", title: o.rows.speaker.title, line: o.rows.speaker.line, tone: styles.howCircle1 },
    { key: "notes", title: o.rows.notes.title, line: o.rows.notes.line, tone: styles.howCircle2 },
    { key: "stop", title: o.rows.stop.title, line: o.rows.stop.line, tone: styles.howCircle3 },
  ];

  const splitAt = o.subline.indexOf(". ");
  const sublineFirst = splitAt >= 0 ? o.subline.slice(0, splitAt + 1) : o.subline;
  const sublineRest = splitAt >= 0 ? o.subline.slice(splitAt + 1) : "";
  const callSarah = `${t.listening.advice.stop.call.short.replace(/:\s*$/, "").trim()} Sarah`;

  return (
    <section className={styles.onboarding} data-testid="welcome-onboarding">
      <div className={styles.hero}>
        <div className={styles.intro}>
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
          <p className={styles.onboardingPrivacy} data-testid="onboarding-privacy">
            {t.welcome.hero.privacy}
          </p>
          <Link href="/help" className={styles.onboardingHelpLink} data-testid="welcome-help-link">
            {t.help.frontLink}
          </Link>
        </div>

        {/* Issue 278: full-bleed painted hillside scene holding whole product pieces (never cropped). */}
        <div className={styles.scenePanel} data-testid="onboarding-capture" aria-hidden="true">
          <HillsideScene />

          <div className={styles.sceneWindow} data-testid="scene-listening-window">
            <div className={styles.winTop}>
              <span className={styles.winLive}>
                <GreenBars />
                <span>{t.topBar.spokenListening}</span>
              </span>
              <span className={styles.winDate}>
                {t.time.today} <span className={styles.winDigits}>10:30</span>
              </span>
            </div>
            <p className={styles.winTitle}>Call from Dr. Patel&apos;s office</p>
            <p className={styles.winCalm}>{t.listening.advice.calm.title.long}.</p>
            <ul className={styles.winNotes}>
              {SCENE_NOTES.map((note) => (
                <li key={note.time} className={styles.winNote}>
                  <span className={styles.winNoteTime}>{note.time}</span>
                  <span className={styles.winNoteText}>{note.text}</span>
                </li>
              ))}
            </ul>
            <div className={styles.winBar} data-testid="scene-window-bar">
              <span className={styles.winTimer}>0:42</span>
              <span className={styles.winStopPill}>{t.topBar.stopListening}</span>
            </div>
          </div>

          <div className={styles.scenePhone} data-testid="scene-phone">
            <div className={styles.phoneScreen}>
              <span className={styles.phoneDot} />
              <span className={styles.phoneCaller}>Dr. Patel&apos;s office</span>
              <span className={styles.phoneTime}>0:42</span>
              <span className={styles.phoneSpeaker}>Speaker</span>
            </div>
          </div>

          <div className={styles.sceneStop} data-testid="scene-stop-card">
            <p className={styles.stopWord}>{t.listening.advice.stop.word}</p>
            <p className={styles.stopHangUp}>{t.listening.advice.stop.hangUp.short}</p>
            <p className={styles.stopWhy}>They asked you to buy gift cards.</p>
            <span className={styles.stopCallPill}>{callSarah}</span>
          </div>
        </div>
      </div>

      <div className={styles.how}>
        <h2 className="visually-hidden">{o.howTitle}</h2>
        <ol className={styles.howRows}>
          {rows.map((row, index) => (
            <li key={row.key} className={styles.howRow} data-testid={`onboarding-row-${row.key}`}>
              <span className={`${styles.howNum} ${row.tone}`} aria-hidden="true">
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
