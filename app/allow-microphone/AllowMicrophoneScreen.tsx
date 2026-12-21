"use client";

import Link from "next/link";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";
import { useT } from "@/lib/i18n/react";
import { markStartIntent } from "@/lib/listening/start-intent";
import styles from "./allow-microphone.module.css";

function MicIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="9" y="3" width="6" height="12" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

export function AllowMicrophoneScreen() {
  const t = useT();
  const a = t.allowMicrophone;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);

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
      // Designer 18:51Z: a denied prompt stays on this screen and explains how to unblock it.
      if (kind === "a") {
        setBusy(false);
        setBlocked(true);
        return;
      }
      router.push(`/problem?kind=${kind}`);
    }
  };

  return (
    <div className={styles.micLayout} data-testid="allow-microphone-screen">
      <div className={styles.micScroll}>
        {/* Granola match: the illustration is dropped on short phones and at large text. */}
        <img className={styles.scene} src="/mycallhelper/brand/scene.svg" alt="" width={360} height={240} />
        <h1 className={styles.title}>{a.title}</h1>
        <p className={styles.lead}>
          {a.lead.before}
          <b>{a.lead.bold}</b>
          {a.lead.after}
        </p>
        {/* Warm boards (issue 236): the blue privacy note carries the privacy points. */}
        <div className={styles.privacyNote} data-testid="allow-privacy-note">
          <span className={styles.privacyIcon} aria-hidden>
            <MicIcon />
          </span>
          <ul className={styles.privacyList}>
            <li className={styles.privacyExtra}>{a.privacy.listen}</li>
            <li>{a.privacy.keep}</li>
            <li>{a.privacy.notes}</li>
            <li className={styles.privacyExtra}>{a.privacy.internet}</li>
            {/* Issue 282: at 175%+ the box keeps only the two short lines and this link. */}
            <li className={styles.privacyMoreItem}>
              <Link href="/help#recorded" className={styles.privacyMore} data-testid="mic-more-privacy">
                {a.morePrivacy}
              </Link>
            </li>
          </ul>
        </div>
        <Link href="/help#recorded" className={styles.morePrivacy} data-testid="mic-more-privacy">
          {t.help.moreAboutPrivacy}
        </Link>
      </div>
      <div className={styles.actionBar}>
        {blocked ? (
          <>
            <p className={styles.blocked} role="alert" data-testid="allow-blocked">
              {a.blocked}
            </p>
            <button type="button" className={styles.continue} onClick={() => void onContinue()} disabled={busy} data-testid="allow-continue">
              {t.problems.tryAgain}
            </button>
          </>
        ) : (
          <button type="button" className={styles.continue} onClick={() => void onContinue()} disabled={busy} data-testid="allow-continue">
            {a.continue}
          </button>
        )}
      </div>
    </div>
  );
}
