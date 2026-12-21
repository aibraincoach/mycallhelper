"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { canListen, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { useT } from "@/lib/i18n/react";
import styles from "./welcome.module.css";

const BANK_NOTES = [
  { time: "4:01", text: "Says he is calling from your bank's fraud team." },
  { time: "4:05", text: "Claims a charge of $940 just went through." },
  { time: "4:09", text: "Says he needs to cancel it right away." },
  { time: "4:12", text: "Asks you to read back the 6-digit code texted to you.", newest: true },
] as const;

function ArtBackdrop() {
  return (
    <svg
      className={styles.artSvg}
      viewBox="0 0 450 780"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id="front-art-base" cx="0.3" cy="0.25" r="0.7">
          <stop offset="0%" stopColor="var(--color-art-gold)" />
          <stop offset="50%" stopColor="var(--color-art-coral)" />
          <stop offset="100%" stopColor="var(--color-art-plum)" />
        </radialGradient>
        <radialGradient id="front-art-teal" cx="0.8" cy="0.8" r="0.65">
          <stop offset="0%" stopColor="var(--color-art-teal)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--color-art-teal)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="front-art-lime" cx="0.75" cy="0.15" r="0.55">
          <stop offset="0%" stopColor="var(--color-art-lime)" stopOpacity="0.85" />
          <stop offset="100%" stopColor="var(--color-art-lime)" stopOpacity="0" />
        </radialGradient>
        <pattern id="front-halftone" width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="4.5" cy="4.5" r="2.1" fill="var(--color-art-halftone)" />
        </pattern>
        <linearGradient id="front-halftone-fade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="white" stopOpacity="0.05" />
          <stop offset="100%" stopColor="white" stopOpacity="0.55" />
        </linearGradient>
        <mask id="front-halftone-mask">
          <rect width="450" height="780" fill="url(#front-halftone-fade)" />
        </mask>
      </defs>
      <rect width="450" height="780" fill="url(#front-art-base)" />
      <rect width="450" height="780" fill="url(#front-art-teal)" />
      <rect width="450" height="780" fill="url(#front-art-lime)" />
      <path
        d="M0 540 C120 475, 290 505, 450 460 L450 780 L0 780 Z"
        fill="var(--color-brand)"
        opacity="0.55"
      />
      <rect width="450" height="780" fill="url(#front-halftone)" mask="url(#front-halftone-mask)" opacity="0.5" />
    </svg>
  );
}

function GreenBars() {
  return (
    <svg className={styles.winBars} viewBox="0 0 24 20" width="14" height="12" aria-hidden="true" focusable="false">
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
    { key: "speaker", title: o.rows.speaker.title, tone: styles.howCircle1 },
    { key: "notes", title: o.rows.notes.title, tone: styles.howCircle2 },
    { key: "stop", title: o.rows.stop.title, tone: styles.howCircle3 },
  ];

  const callSarah = `${t.listening.advice.stop.call.short.replace(/:\s*$/, "").trim()} Sarah`;

  return (
    <section className={styles.onboarding} data-testid="welcome-onboarding">
      <div className={styles.hero}>
        <div className={styles.intro}>
          <div className={styles.freeChip} data-testid="onboarding-free-chip">
            <span className={styles.freeBadge}>{o.freeBadge}</span>
            <span className={styles.freeLine}>{o.freeLine}</span>
          </div>

          <h1 className={styles.onboardingTitle}>{o.headline}</h1>

          <p className={styles.onboardingSubline} data-testid="onboarding-subline">
            <span className={styles.sublineLong}>{o.subline}</span>
            <span className={styles.sublineShort}>{o.sublineShort}</span>
          </p>

          <div className={styles.actions}>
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
              <span className={styles.realCallLong}>{o.realCall}</span>
              <span className={styles.realCallShort}>{o.realCallShort}</span>
            </button>
          </div>

          <p className={styles.onboardingPrivacy} data-testid="onboarding-privacy">
            <span className={styles.privacyLong}>{t.welcome.hero.privacy}</span>
            <span className={styles.privacyShort}>{o.privacyShort}</span>
          </p>

          <div className={styles.how}>
            <h2 className="visually-hidden">{o.howTitle}</h2>
            <ol className={styles.howRows}>
              {rows.map((row, index) => (
                <li key={row.key} className={styles.howRow} data-testid={`onboarding-row-${row.key}`}>
                  <span className={`${styles.howNum} ${row.tone}`} aria-hidden="true">
                    {index + 1}
                  </span>
                  <span className={styles.howRowTitle}>{row.title}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Issue 278 (9:35 revision): art backdrop bleeding right, lime notepad, bank-call
            Listening window, STOP phone, and kitchen people tile. Every piece is whole. */}
        <div className={styles.pictureStage} data-testid="onboarding-capture" aria-hidden="true">
          <div className={styles.artBackdrop}>
            <ArtBackdrop />
          </div>

          <div className={styles.notepad} data-testid="scene-notepad">
            <span className={styles.notepadSpine} />
            <p className={styles.notepadHand}>If unsure, call Sarah 555-0142</p>
          </div>

          <div className={styles.sceneWindow} data-testid="scene-listening-window">
            <div className={styles.winDots}>
              <span className={styles.dotRed} />
              <span className={styles.dotYellow} />
              <span className={styles.dotGreen} />
            </div>
            <p className={styles.winTitle}>Call from &ldquo;your bank&rdquo;</p>
            <div className={styles.winChips}>
              <span className={styles.winDateChip}>
                {t.time.today} <span className={styles.winDigits}>10:30</span>
              </span>
              <span className={styles.winLiveChip}>
                <GreenBars />
                <span>{t.topBar.spokenListening}</span>
                <span className={styles.winDigits}>4:12</span>
              </span>
            </div>
            <ul className={styles.winNotes}>
              {BANK_NOTES.map((note) => (
                <li
                  key={note.time}
                  className={`${styles.winNote} ${"newest" in note && note.newest ? styles.winNoteNewest : ""}`}
                  data-testid={"newest" in note && note.newest ? "scene-newest-note" : undefined}
                >
                  <span className={styles.winNoteTime}>{note.time}</span>
                  <span className={styles.winNoteText}>{note.text}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.peopleTile} data-testid="scene-people-tile">
            <div className={styles.peopleArt}>
              <img className={styles.peopleImg} src="/mycallhelper/brand/scene.svg" alt="" width={198} height={116} />
            </div>
            <p className={styles.peopleCaption}>Phone on speaker, next to the screen</p>
          </div>

          <div className={styles.stopPhone} data-testid="scene-stop-card">
            <div className={styles.stopPhoneInner}>
              <p className={styles.stopWord}>{t.listening.advice.stop.word}</p>
              <p className={styles.stopHangUp}>{t.listening.advice.stop.hangUp.short}</p>
              <p className={styles.stopWhy}>He asked for the code the bank texted you.</p>
              <span className={styles.stopCallPill}>{callSarah}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
