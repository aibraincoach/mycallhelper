"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";
import { useT } from "@/lib/i18n/react";
import { markStartIntent } from "@/lib/listening/start-intent";
import { MoreBelow } from "@/components/MoreBelow";
import { useBarFit } from "@/components/useBarFit";
import styles from "./allow-microphone.module.css";

// Mic step (board Missing-C frame 10): Literata title, the lead line, a two-paragraph muted
// privacy notice above a grey sample of the browser's microphone prompt
// (Use your microphone? Block / Allow), and the olive "Allow the microphone" button with the
// underlined "I pressed Block by mistake" link under it.
export function AllowMicrophoneScreen() {
  const t = useT();
  const a = t.allowMicrophone;
  const n = t.privacyNotice;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // Issue 406: the bar stays pinned while at least three lines of the notice show above the
  // pill; otherwise it follows the words (components/useBarFit.ts).
  const layoutRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const wordsEndRef = useRef<HTMLSpanElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const blockedRef = useRef<HTMLParagraphElement>(null);
  const fit = useBarFit({ layout: layoutRef, scroller: scrollRef, words: noticeRef }, [blocked]);
  useEffect(() => {
    // The Block-by-mistake link disappears; keep keyboard focus at the explanation.
    if (blocked) blockedRef.current?.focus({ preventScroll: true });
  }, [blocked]);
  useEffect(() => {
    // Only where the page itself scrolls; elsewhere the message is in the pinned bar.
    if (blocked && fit === "unpinned") blockedRef.current?.scrollIntoView({ block: "start" });
  }, [blocked, fit]);

  const onContinue = async () => {
    setBusy(true);
    setBlocked(false);
    try {
      const source = await openMicrophone();
      source.stop();
      markStartIntent(); // issue 166: this press is the consent
      router.push("/listening");
    } catch (error) {
      const kind = error instanceof AudioSourceError ? error.kind : "b";
      // A denied prompt stays on this screen and explains how to unblock it.
      if (kind === "a") {
        setBusy(false);
        setBlocked(true);
        return;
      }
      router.push(`/problem?kind=${kind}`);
    }
  };

  return (
    <div className={styles.micLayout} data-testid="allow-microphone-screen" ref={layoutRef}>
      <div className={styles.micScroll} data-testid="allow-scroll" ref={scrollRef}>
        {/* Stays put while everything fits; otherwise it scrolls with the rest. */}
        <div className={styles.micHead}>
          <h1 className={styles.title}>{a.title}</h1>
          <p className={styles.lead}>
            {a.lead.before}
            <b>{a.lead.bold}</b>
            {a.lead.after}
          </p>
        </div>
        {/* The privacy notice: two short paragraphs above the drawing, directly after the lead. */}
        <div className={styles.notice} data-testid="allow-notice" ref={noticeRef}>
          <p className={styles.quietNote} data-testid="allow-quiet-note">
            {n.sent}
          </p>
          <p className={styles.quietNote} data-testid="allow-notice-why">
            {n.why}
          </p>
        </div>
        {/* A drawing of the browser's prompt; never a real prompt. */}
        <div className={styles.promptSample} data-testid="allow-prompt-sample" aria-hidden="true">
          <div className={styles.promptCard}>
            <p className={styles.promptAsk}>{a.drawingAsk}?</p>
            <div className={styles.promptActions}>
              <span className={styles.promptBlock}>{a.drawingBlock}</span>
              <span className={styles.promptAllow}>{a.drawingAllow}</span>
            </div>
          </div>
        </div>
        {/* Pinned bar, scrolling words: the Block link ends the words. Hidden otherwise. */}
        {!blocked ? (
          <button
            type="button"
            className={`${styles.blockedLink} ${styles.scrollLink}`}
            onClick={() => setBlocked(true)}
            data-testid="allow-blocked-link-scroll"
          >
            {a.blockedLink}
          </button>
        ) : null}
        <span ref={wordsEndRef} className={styles.wordsEnd} aria-hidden="true" />
      </div>
      {fit === "pinned" ? (
        <div className={styles.pillAnchor}>
          <MoreBelow target={wordsEndRef} scroller={scrollRef} />
        </div>
      ) : null}
      <div className={styles.actionBar}>
        {blocked ? (
          <p className={styles.blocked} role="alert" tabIndex={-1} data-testid="allow-blocked" ref={blockedRef}>
            {a.blocked}
          </p>
        ) : null}
        <button
          type="button"
          className={styles.continue}
          onClick={() => void onContinue()}
          disabled={busy}
          data-testid="allow-continue"
          ref={continueRef}
        >
          {blocked ? t.problems.tryAgain : a.continue}
        </button>
        {!blocked ? (
          <button
            type="button"
            className={styles.blockedLink}
            onClick={() => setBlocked(true)}
            data-testid="allow-blocked-link"
          >
            {a.blockedLink}
          </button>
        ) : null}
      </div>
      {fit === "unpinned" ? <MoreBelow target={continueRef} /> : null}
    </div>
  );
}
