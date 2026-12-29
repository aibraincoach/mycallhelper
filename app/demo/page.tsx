"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { rememberSampleStart, sampleReturnStore } from "@/lib/listening/sample-return";
import { useT } from "@/lib/i18n/react";
import { Button } from "@/components/v5/Button";
import { usePhoneBigText } from "@/lib/listening/use-phone-big-text";
import { usePinnedDock } from "@/components/v5/usePinnedDock";
import { MoreBelow } from "@/components/MoreBelow";
import styles from "./demo.module.css";

/** How long /demo waits for the browser to start audio by itself before asking for a press. */
const SELF_START_WAIT_MS = 400;

/**
 * Public entry for README / Product Hunt: starts the §9 sample through the real path.
 * A browser that keeps audio suspended until a press (Chrome on a direct link, Safari)
 * gets the V3 practice-call start screen. Browsers that start audio by themselves go
 * straight to the sample and never see it.
 */
export default function DemoEntryPage() {
  const d = useT().demo;
  const router = useRouter();
  const [needsPress, setNeedsPress] = useState(false);
  const narrowBig = usePhoneBigText("(max-width: 359.98px)");
  const dock = usePinnedDock(needsPress, narrowBig);
  const end = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let done = false;
    // Issue 345: a sample started here (typed address, README link) goes back
    // to the front page. A sample started from a demo link keeps that start:
    // the link already remembered it before this page mounted.
    if (!sampleReturnStore.get()) rememberSampleStart(window.location.pathname);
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

  const actions = (
    <div ref={dock} className={styles.actions} data-v5-page-dock="">
      <Button kind="main" data-testid="demo-start-button" onClick={() => { primeDemoAudio(); router.replace("/listening?demoSample=1"); }}>{d.start}</Button>
    </div>
  );

  return (
    <div className={styles.screen} data-v5-screen="" data-testid="demo-start-screen">
      <h1>{d.title}</h1>
      {narrowBig && actions}
      <p>{d.lede}</p>
      <ul role="list" className={styles.ticks}>
        {d.ticks.map(tick => (
          <li key={tick} className={styles.tick}>
            <svg className={styles.check} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
            <span>{tick}</span>
          </li>
        ))}
      </ul>
      {!narrowBig && actions}
      <p className={styles.small} ref={end}>{d.hint}</p>
      <MoreBelow target={end} dockRef={dock} v5 />
    </div>
  );
}
