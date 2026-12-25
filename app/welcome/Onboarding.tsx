"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { canListen, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { useT } from "@/lib/i18n/react";
import styles from "./welcome.module.css";

function splitFirstSentence(text: string): [string, string] {
  const idx = text.indexOf(". ");
  if (idx === -1) return [text, ""];
  return [text.slice(0, idx + 1), text.slice(idx + 1)];
}

export function Onboarding() {
  const t = useT();
  const o = t.welcome.onboarding;
  const router = useRouter();
  const [subFirst, subRest] = splitFirstSentence(o.subline);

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
          <h1 className={styles.onboardingTitle}>{o.headline}</h1>

          <p className={styles.onboardingSubline} data-testid="onboarding-subline">
            <span data-testid="onboarding-subline-first">{subFirst}</span>
            {subRest ? (
              <span className={styles.onboardingSublineRest} data-testid="onboarding-subline-rest">
                {subRest}
              </span>
            ) : null}
          </p>

          <div className={styles.actions}>
            <Link
              href="/demo"
              className={styles.onboardingButton}
              data-testid="welcome-try-sample"
              onClick={() => {
                markFirstVisitDone();
                primeDemoAudio();
                rememberSampleStart(window.location.pathname);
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
          </div>

          <div className={styles.metaRow}>
            <p className={styles.onboardingPrivacy} data-testid="onboarding-privacy">
              {o.privacy}
            </p>
            <Link href="/help" className={styles.onboardingHelpLink} data-testid="welcome-help-link">
              {t.help.frontLink}
            </Link>
          </div>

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

        {/* Issue 278 (one-second test): one large whole STOP screen inside a plain tablet frame
            (radius 28, 10px ink bezel, 560px wide on laptop, 100% on phone, hidden at 175%+).
            Every word inside is at least 20px. No collage, backdrop, notepad, tile, or hillside. */}
        <div className={styles.tabletFrame} data-testid="onboarding-capture" aria-hidden="true">
          <div className={styles.tabletStop} data-testid="scene-stop-card">
            <p className={styles.stopWord}>{t.listening.advice.stop.word}</p>
            <p className={styles.stopHangUp}>{t.listening.advice.stop.hangUp.short}</p>
            <p className={styles.stopWhy}>He asked for the code the bank texted you. A real bank never asks for it.</p>
            <span className={styles.stopCallPill}>{callSarah}</span>
          </div>

          <div className={styles.tabletNoteWrap}>
            <div className={styles.tabletNote} data-testid="scene-newest-note">
              <span className={styles.tabletNoteTime}>4:12</span>
              <span className={styles.tabletNoteText}>Asks you to read back the 6-digit code texted to you.</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
