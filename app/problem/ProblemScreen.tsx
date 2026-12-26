"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";
import { isProblemKind, problemsCopy } from "@/lib/listening/problems";
import { markStartIntent } from "@/lib/listening/start-intent";
import { MoreBelow } from "@/components/MoreBelow";
import { useBarFit } from "@/components/useBarFit";
import { ProblemPanel } from "./ProblemPanel";
import { useT } from "@/lib/i18n/react";
import styles from "./problem.module.css";

// Packet §4.8 a, b and e: the problems that stop listening from starting.
// (c and d happen while listening and are shown inside the listening screen,
// which keeps the text and the timer.) The way back is the "My calls" button
// in the top bar; there is no second back button.
// Issue 375: at large text the words scroll above the pinned bar, with the pill while
// any are hidden; the bar un-pins only where fewer than three lines would show above
// the pill (components/useBarFit.ts).
export function ProblemScreen() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("kind");
  const kind = isProblemKind(raw) ? raw : "d";
  const [busy, setBusy] = useState(false);
  // Review finding F3: a press that fails is announced: the same problem again, or
  // (issue 190) the new problem once its page shows. Held with the kind it is for, so
  // the old title is never announced on the way to the new one.
  const [announce, setAnnounce] = useState<{ kind: string; n: number }>({ kind, n: 0 });
  const layoutRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const wordsRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLSpanElement>(null);
  const tryAgainRef = useRef<HTMLButtonElement>(null);
  const myCallsRef = useRef<HTMLAnchorElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  // Stable, so MoreBelow doesn't subscribe again.
  const panel = useMemo<[typeof cardRef, typeof cardRef]>(() => [cardRef, cardRef], []);
  const fit = useBarFit({ layout: layoutRef, scroller: scrollRef, words: wordsRef }, [kind]);
  // A tab stop only while the box scrolls itself; when everything fits, or the
  // page scrolls, it would do nothing. Kept while focused so focus is never lost.
  const [boxHeld, setBoxHeld] = useState(false);

  const tryAgain = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const source = await openMicrophone();
      source.stop();
      markStartIntent(); // issue 166: this press is the consent
      router.push("/listening");
    } catch (error) {
      setBusy(false);
      const next = error instanceof AudioSourceError ? error.kind : "b";
      setAnnounce((a) => ({ kind: next, n: a.n + 1 }));
      if (next !== kind) router.replace(`/problem?kind=${next}`);
    }
  };

  return (
    <div className={styles.page} data-testid="problem-page" ref={layoutRef}>
      <div
        className={styles.scroll}
        data-testid="problem-scroll"
        ref={scrollRef}
        tabIndex={fit === "pinned" || fit === "split" || boxHeld ? 0 : undefined}
        onFocus={(e) => {
          if (e.target === e.currentTarget) setBoxHeld(true);
        }}
        onBlur={(e) => {
          if (e.target === e.currentTarget) setBoxHeld(false);
        }}
        role="region"
        aria-label={t.problems.pageTitle}
      >
        <h1 className={styles.pageTitle}>{t.problems.pageTitle}</h1>
        <div className={styles.words} data-testid="problem-words" ref={wordsRef}>
          <ProblemPanel cardRef={cardRef} kind={kind} announce={announce.kind === kind ? announce.n : 0} />
        </div>
        <span ref={endRef} className={styles.wordsEnd} aria-hidden="true" />
      </div>
      {fit === "pinned" ? (
        <div className={styles.pillAnchor}>
          <MoreBelow target={endRef} scroller={scrollRef} panel={panel} />
        </div>
      ) : null}
      {/* Item 9 (board Missing-D frames 14a-14e): Try again is full width BELOW the card,
          with the underlined "Go to My calls" text link under it. */}
      <div className={styles.bar}>
        {problemsCopy(t)[kind].tryAgain ? (
          <button
            type="button"
            className={styles.tryAgain}
            onClick={() => void tryAgain()}
            disabled={busy}
            aria-busy={busy || undefined}
            data-testid="problem-try-again"
            ref={tryAgainRef}
          >
            {t.problems.tryAgain}
          </button>
        ) : null}
        <Link
          href="/my-calls"
          className={styles.goToMyCalls}
          data-testid="problem-go-to-my-calls"
          ref={myCallsRef}
        >
          {t.problems.goToMyCalls}
        </Link>
      </div>
      {fit === "unpinned" ? (
        <MoreBelow target={problemsCopy(t)[kind].tryAgain ? tryAgainRef : myCallsRef} panel={panel} />
      ) : null}
    </div>
  );
}
