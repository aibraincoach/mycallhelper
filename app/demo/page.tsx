"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import styles from "./demo.module.css";

/** How long /demo waits for the browser to start audio by itself before asking for a press. */
const SELF_START_WAIT_MS = 400;

/**
 * Public entry for README / Product Hunt: starts the §9 sample through the real path.
 * #80 Part B: a browser that keeps audio suspended until a press (Chrome on a
 * direct link, Safari) gets one button. Browsers that start audio by themselves
 * go straight to the sample and never see it.
 */
export default function DemoEntryPage() {
  const router = useRouter();
  const [needsPress, setNeedsPress] = useState(false);

  useEffect(() => {
    let done = false;
    const ctx = primeDemoAudio();
    const go = () => {
      if (done) return;
      done = true;
      router.replace("/listening?demoSample=1");
    };
    if (ctx.state === "running") {
      go();
      return;
    }
    const onChange = () => {
      if (ctx.state === "running") go();
    };
    ctx.addEventListener("statechange", onChange);
    const timer = setTimeout(() => {
      if (!done) setNeedsPress(true);
    }, SELF_START_WAIT_MS);
    return () => {
      done = true;
      clearTimeout(timer);
      ctx.removeEventListener("statechange", onChange);
    };
  }, [router]);

  if (!needsPress) return null;

  return (
    <div className={styles.screen} data-testid="demo-start-screen">
      <h1 className={styles.title}>Sample call</h1>
      <p className={styles.lede}>
        This plays a made-up scam call so you can see what I do. It doesn&apos;t use your microphone.
      </p>
      <div className={styles.pin}>
        <button
          type="button"
          className={styles.startButton}
          data-testid="demo-start-button"
          onClick={() => {
            primeDemoAudio(); // resume inside the press
            router.replace("/listening?demoSample=1");
          }}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" className={styles.play}>
            <path d="M7 4.5v15l12.5-7.5z" />
          </svg>
          <span>Start the sample call</span>
        </button>
      </div>
    </div>
  );
}
