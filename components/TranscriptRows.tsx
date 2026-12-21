"use client";

import { isVerbatimQuote } from "@/lib/server/scam-check/rules";
import { formatNoteTime } from "@/lib/listening/top-bar-store";

// Issue 281: one row per completed turn. The same rows are used on the saved call's
// Everything said tab, the live "Said just now" strip and the live Everything said view.
// Every row looks the same: no speaker names or labels, because a speakerphone mixes
// both voices into one microphone and the speech service gives no speaker field.

export type TranscriptSegment = {
  /** Seconds from the call start. */
  at: number;
  text: string;
  /** The turn still being spoken (live views only). */
  live?: boolean;
};

type Props = {
  segments: TranscriptSegment[];
  /** Quotes from STOP or Be careful reasons; a row quoting one gets the red wash and bold. */
  quotes?: string[];
  /** The plain line above the rows saying who spoke is not known. */
  voicesNote?: string;
  className?: string;
  testId?: string;
  hidden?: boolean;
};

export function TranscriptRows({ segments, quotes = [], voicesNote, className, testId = "transcript", hidden }: Props) {
  return (
    <div className={`transcript${className ? ` ${className}` : ""}`} data-testid={testId} hidden={hidden}>
      {voicesNote ? (
        <p className="transcript-voices" data-testid="transcript-voices">
          {voicesNote}
        </p>
      ) : null}
      {segments.length ? (
        <ol className="transcript-rows" data-testid="transcript-rows">
          {segments.map((segment, i) => {
            const quoted = quotes.length > 0 && quotes.some((quote) => isVerbatimQuote(quote, segment.text));
            // A pause of 6 seconds or more between turns opens the rows apart.
            const paused = i > 0 && segment.at - segments[i - 1].at >= 6;
            const cls = [
              "transcript-row",
              quoted ? "transcript-row-quoted" : "",
              paused ? "transcript-row-pause" : "",
              segment.live ? "transcript-row-live" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <li
                key={i}
                className={cls}
                data-testid="transcript-row"
                data-quoted={quoted ? "true" : "false"}
                data-live={segment.live ? "true" : undefined}
              >
                <span className="transcript-time" data-testid="transcript-time">
                  {formatNoteTime(segment.at)}
                </span>
                <span className="transcript-text" data-testid="transcript-text">
                  {segment.text}
                </span>
              </li>
            );
          })}
        </ol>
      ) : null}
    </div>
  );
}
