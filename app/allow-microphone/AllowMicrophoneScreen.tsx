"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";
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
  return (
    <div className={styles.browserCard} aria-hidden data-testid="allow-browser-drawing">
      <p className={styles.browserCardSite}>antiscamtools.tech wants to</p>
      <div className={styles.browserCardRow}>
        <MicIcon />
        Use your microphone
      </div>
      <div className={styles.browserCardActions}>
        <span className={styles.browserBlock}>Block</span>
        <span className={styles.browserAllow}>Allow</span>
      </div>
    </div>
  );
}

export function AllowMicrophoneScreen() {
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
      <h1>One more step</h1>
      <p className={styles.lead}>
        When you press Continue, your browser will ask if this page can use the microphone. Press <b>Allow</b>.
      </p>
      <BrowserPromptDrawing />
      <p className={styles.caption}>Drawing of a typical browser question. It looks a little different in each browser.</p>
      <button type="button" className={styles.continue} onClick={() => void onContinue()} disabled={busy} data-testid="allow-continue">
        Continue
      </button>
    </div>
  );
}