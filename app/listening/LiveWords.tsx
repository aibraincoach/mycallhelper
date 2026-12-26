"use client";

import { memo, useLayoutEffect, useRef, useState } from "react";
import type { TranscriptSegment } from "@/components/TranscriptRows";
import { useT } from "@/lib/i18n/react";

/** Past MOST finished letters the strip lets the oldest go, down to about KEEP: far more than two lines. */
const MOST = 1600;
const KEEP = 800;

/** The first letter after `from` that starts a line as drawn, or 0 when none is found. */
function lineStart(text: Text, from: number): number {
  const range = document.createRange();
  const top = (i: number) => {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    return range.getClientRects()[0]?.top;
  };
  let last = top(from);
  for (let i = from + 1; i < text.length; i++) {
    if (text.data[i] === " ") continue;
    const now = top(i);
    if (now !== undefined && last !== undefined && now > last + 1) return i;
    last = now ?? last;
  }
  return 0;
}

/** Finished phrases: one run of text, so a phrase that ends changes colour and nothing moves. */
const Finished = memo(function Finished({ text }: { text: string }) {
  return <span data-testid="live-finished">{text}</span>;
});

/**
 * "Said just now" (issue 465, designer's ruling on issue 250): the words as they are heard, newest
 * always on the last line. Drawn twice, pinned above the bottom bar and in the scroll under the card;
 * `useBarFit` picks one and its lines (`data-strip` on the screen: 2, 1 or flow). Never spoken by a
 * screen reader: it would talk over the call. Every word is kept in Everything said.
 */
export function LiveWords({ place, segments, muted }: { place: "bar" | "flow"; segments: TranscriptSegment[]; muted: boolean }) {
  const t = useT();
  const view = useRef<HTMLDivElement>(null);
  const live = segments.length && segments[segments.length - 1].live ? segments[segments.length - 1].text : "";
  const all = segments.filter((s) => !s.live).map((s) => s.text).join(" ");
  // A 45-minute call is some 40,000 letters. Cut at the start of a line, so no line that shows changes.
  const [cut, setCut] = useState(0);
  const from = cut < all.length ? cut : 0;
  const done = all.slice(from);
  useLayoutEffect(() => {
    if (done.length <= MOST) return;
    const start = done.length - KEEP;
    const text = view.current?.querySelector('[data-testid="live-finished"]')?.firstChild;
    // The copy that isn't showing has no lines: the start of any word will do.
    const at = !view.current?.getClientRects().length ? done.indexOf(" ", start) + 1 : text instanceof Text ? lineStart(text, start) : 0;
    if (at > 0) setCut(from + at);
  }, [done, from]);
  return (
    <div className="said-now" data-place={place} data-muted={muted ? "true" : undefined} aria-hidden="true" data-testid={place === "bar" ? "live-strip" : "live-strip-flow"}>
      <p className="said-now-label">{t.listening.notes.saidJustNow}</p>
      <div className="said-now-view" ref={view}>
        <p className="said-now-words" data-testid="live-words">
          {done || live ? (
            <>
              <Finished text={done} />
              {live ? (
                <>
                  {done ? " " : ""}
                  <span className="said-now-live" data-testid="live-partial">
                    {live}
                  </span>
                </>
              ) : null}
            </>
          ) : (
            <span className="said-now-live said-now-none">{t.listening.notes.saidNothingYet}</span>
          )}
        </p>
      </div>
    </div>
  );
}
