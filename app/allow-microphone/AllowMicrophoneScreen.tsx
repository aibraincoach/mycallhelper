"use client";

import { useState } from "react";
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

function BrowserPromptDrawing() {
  const a = useT().allowMicrophone;
  return (
    <div className={styles.browserCard} aria-hidden data-testid="allow-browser-drawing">
      <p className={styles.browserCardSite}>{a.drawingSite}</p>
      <div className={styles.browserCardRow}>
        <MicIcon />
        {a.drawingAsk}
      </div>
      <div className={styles.browserCardActions}>
        <span className={styles.browserBlock}>{a.drawingBlock}</span>
        <span className={styles.browserAllow}>{a.drawingAllow}</span>
      </div>
    </div>
  );
}

export function AllowMicrophoneScreen() {
  const t = useT();
  const a = t.allowMicrophone;
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const onContinue = async () => {
    setBusy(true);
    try {
      const source = await openMicrophone();
      source.stop();
      markStartIntent(); // issue 166: this press is the consent
      router.push("/listening");
    } catch (error) {
      const kind = error instanceof AudioSourceError ? error.kind : "b";
      router.push(`/problem?kind=${kind}`);
    }
  };

  return (
    <div className={styles.micLayout} data-testid="allow-microphone-screen">
      <h1>{a.title}</h1>
      <p className={styles.lead}>
        {a.lead.before}
        <b>{a.lead.bold}</b>
        {a.lead.after}
      </p>
      {/* Warm boards (issue 236, designer ruling): the privacy points from Welcome's "Good to know" live here. */}
      <div className={styles.privacyNote} data-testid="allow-privacy-note">
        <span className={styles.privacyIcon} aria-hidden>
          <MicIcon />
        </span>
        <ul className={styles.privacyList}>
          <li>{t.welcome.hero.privacy}</li>
          <li>{t.welcome.goodToKnow.sent}</li>
          <li className={styles.storageWide}>{t.welcome.goodToKnow.storageWide}</li>
          <li className={styles.storagePhone}>{t.welcome.goodToKnow.storagePhone}</li>
        </ul>
      </div>
      <BrowserPromptDrawing />
      <p className={styles.caption}>{a.caption}</p>
      <button type="button" className={styles.continue} onClick={() => void onContinue()} disabled={busy} data-testid="allow-continue">
        {a.continue}
      </button>
    </div>
  );
}