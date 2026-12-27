"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart } from "@/lib/listening/sample-return";
import { canListen, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { MoreBelow } from "@/components/MoreBelow";
import { useBarFit } from "@/components/useBarFit";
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

  // Issue 375: at large text the words scroll above the pinned bar, with the pill while
  // any are hidden. Where fewer than three lines would show above the pill, only the sample
  // button stays pinned and "Start on a real call" follows the words; the bar un-pins fully
  // only where even that leaves too few (components/useBarFit.ts).
  const layoutRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wordsRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLSpanElement>(null);
  const sampleRef = useRef<HTMLAnchorElement>(null);
  const leadRef = useRef<HTMLParagraphElement>(null);
  const fit = useBarFit({ layout: layoutRef, scroller: scrollRef, words: wordsRef, lead: leadRef }, []);
  // A tab stop only while the box scrolls itself; when everything fits, or the
  // page scrolls, it would do nothing. Kept while focused so focus is never lost.
  const [boxHeld, setBoxHeld] = useState(false);

  // In the split state this button is among the words. The one in the bar stays in the page,
  // hidden by the styles, because the other states are measured with it there.
  const realCall = (here: boolean) => (
    <button
      type="button"
      className={styles.onboardingRealCall}
      data-testid={here ? "welcome-start-real-call" : undefined}
      data-fit-key="real-call"
      onClick={() => void startRealCall()}
    >
      {o.realCall}
    </button>
  );

  // When everything fits, these come after the buttons. When it doesn't, they join the words that
  // scroll, with the help link last. Same boxes and margins either way, so the choice can't flip.
  const how = (
    <div className={styles.how}>
      <h2 className="visually-hidden">{o.howTitle}</h2>
      <ol role="list" className={styles.howRows}>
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
  );
  const meta = (
    <div className={styles.metaRow}>
      <p className={styles.onboardingPrivacy} data-testid="onboarding-privacy">
        {o.privacy}
      </p>
      <Link href="/help" className={styles.onboardingHelpLink} data-testid="welcome-help-link" data-fit-key="help">
        {t.help.frontLink}
      </Link>
    </div>
  );

  return (
    <section className={styles.onboarding} data-testid="welcome-onboarding" ref={layoutRef}>
      <div className={styles.hero}>
        <div className={styles.intro}>
          <div
            className={styles.introScroll}
            data-testid="welcome-scroll"
            ref={scrollRef}
            tabIndex={fit === "pinned" || fit === "split" || boxHeld ? 0 : undefined}
            onFocus={(e) => {
              if (e.target === e.currentTarget) setBoxHeld(true);
            }}
            onBlur={(e) => {
              if (e.target === e.currentTarget) setBoxHeld(false);
            }}
            role="region"
            aria-label={o.headline}
          >
            <h1 className={styles.onboardingTitle}>{o.headline}</h1>

            <div className={styles.words} data-testid="welcome-words" ref={wordsRef}>
              <p className={styles.onboardingSubline} data-testid="onboarding-subline" ref={leadRef}>
                <span data-testid="onboarding-subline-first">{subFirst}</span>
                {subRest ? (
                  <span className={styles.onboardingSublineRest} data-testid="onboarding-subline-rest">
                    {subRest}
                  </span>
                ) : null}
              </p>

              {fit === "fits" ? null : (
                <>
                  {fit === "split" ? realCall(true) : null}
                  {how}
                  {meta}
                </>
              )}
            </div>
            <span ref={endRef} className={styles.wordsEnd} aria-hidden="true" />
          </div>
          {fit === "pinned" || fit === "split" ? (
            <div className={styles.pillAnchor}>
              <MoreBelow target={endRef} scroller={scrollRef} />
            </div>
          ) : null}
          <div className={styles.bar}>
            <div className={styles.actions}>
              <Link
                href="/demo"
                className={styles.onboardingButton}
                data-testid="welcome-try-sample"
                ref={sampleRef}
                onClick={() => {
                  markFirstVisitDone();
                  primeDemoAudio();
                  rememberSampleStart(window.location.pathname);
                }}
              >
                {t.myCalls.trySample}
              </Link>
              {realCall(fit !== "split")}
            </div>
          </div>
          {fit === "fits" ? (
            <>
              {meta}
              {how}
            </>
          ) : null}
          {fit === "unpinned" ? <MoreBelow target={sampleRef} /> : null}
        </div>

        {/* Issue 278 (one-second test): one large whole STOP screen inside a plain tablet frame
            (radius 28, 10px ink bezel, 560px wide on laptop, 100% on phone, hidden at 175%+).
            It shows whole or not at all (.picture). Every word inside is at least 20px. No collage, backdrop, notepad, tile, or hillside. */}
        <div className={styles.picture} aria-hidden="true">
          <div className={styles.tabletFrame} data-testid="onboarding-capture">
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
      </div>
    </section>
  );
}
