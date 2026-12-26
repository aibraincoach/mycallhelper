"use client";

import { memo, useLayoutEffect, useRef } from "react";
import type { TranscriptSegment } from "@/components/TranscriptRows";
import { useT } from "@/lib/i18n/react";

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
  const done = segments.filter((s) => !s.live).map((s) => s.text).join(" ");
  // The fade is only for words that really leave at the top.
  useLayoutEffect(() => {
    const box = view.current;
    if (!box) return;
    const measure = () => {
      box.dataset.over = String((box.firstElementChild as HTMLElement).offsetHeight > box.clientHeight + 1);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(box);
    sizes.observe(box.firstElementChild!);
    return () => sizes.disconnect();
  }, []);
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
