"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { shownNotes, type LevelState } from "@/lib/listening/level";
import { useT } from "@/lib/i18n/react";
import { formatNoteTime } from "@/lib/listening/top-bar-store";
import { TranscriptRows, type TranscriptSegment } from "@/components/TranscriptRows";

// The Notes panel (packet §0 rule 4, §4.4). Notes stick to the newest line;
// if the person scrolls up, the panel stops following and "Notes below"
// (components/MoreBelow.tsx) shows; at the end of the notes it follows again. Older lines fade at the top edge. The tab switch
// shows the word-for-word text; on phones at 175%+ during a warning the
// switch is hidden (CSS) and the Notes view is forced.

type Props = {
  state: LevelState;
  /** Issue 281: every completed turn with its time, plus the turn still being spoken. */
  segments: TranscriptSegment[];
  /** Quotes from STOP or Be careful reasons; a row quoting one gets the red wash. */
  quotes?: string[];
  /** The plain line above the rows saying who spoke is not known. */
  voicesNote?: string;
  /** Issue 242: seconds from the call start for each model note, aligned with its index. */
  times?: number[];
  /** Designer 18:51Z: the Notes chip in the header switches to Everything said. */
  view: "notes" | "all";
  saveFailed?: boolean;
  /** ISO time the call started, for the time of a reason's own line (issue 477). */
  startedAt?: string;
};

export function NotesPanel({ state, segments, quotes, voicesNote, times, view, startedAt, saveFailed }: Props) {
  const words = useT().listening.notes;
  const { title: carefulLabel, theySaid } = useT().listening.advice.careful;
  const f = useT().format;
  const stopLabel = useT().listening.v4.stop.word;
  const listRef = useRef<HTMLDivElement | null>(null);
  const followRef = useRef(true);
  /** The scrollTop the last onScroll saw (after any snap or follow), to tell up from down. */
  const lastTopRef = useRef(0);
  const [scrolled, setScrolled] = useState(false);
  const notes = shownNotes(state);

  // Start each view at its own resting position, so the first scroll event is never
  // misread as a move up from an earlier view.
  useLayoutEffect(() => {
    lastTopRef.current = listRef.current?.scrollTop ?? 0;
  }, [view]);

  // Issue 261 / 282 audit: the newest note is never faded. The top fade (at most 64px)
  // covers only the older notes above it: its height stops where the newest note starts.
  const syncFade = () => {
    const el = listRef.current;
    if (!el) return;
    const all = el.querySelectorAll<HTMLElement>('[data-testid="note"]');
    const last = all[all.length - 1];
    if (el.scrollTop > 0 && last) {
      const lastTop = last.getBoundingClientRect().top - el.getBoundingClientRect().top;
      const fade = Math.max(0, Math.min(64, Math.round(lastTop)));
      el.style.setProperty("--note-fade", `${fade}px`);
    } else {
      el.style.removeProperty("--note-fade");
    }
  };

  const follow = () => {
    const el = listRef.current;
    if (!el) return;
    // Designer ruling 18:14Z: when the newest note is taller than the panel
    // (320x500 at 200%), show it from its FIRST line — the older notes above give way —
    // instead of scrolling to its end. Shorter notes still stick to the newest line.
    const all = el.querySelectorAll<HTMLElement>('[data-testid="note"]');
    const last = all[all.length - 1];
    if (last && last.offsetHeight > el.clientHeight) {
      el.scrollTop += last.getBoundingClientRect().top - el.getBoundingClientRect().top;
    } else {
      el.scrollTop = el.scrollHeight;
    }
    // Record what the app's own move did: its scroll event arrives with no change.
    lastTopRef.current = el.scrollTop;
    syncFade();
  };

  // Only the person can stop the following: layout changes (new notes, a
  // drop step, a text step) also fire scroll events, and those must never
  // count as "scrolled up to read". Wheel, touch (move too, so a pan that
  // starts just as content arrives is still marked) and keys mark the person.
  const userRef = useRef(false);
  const userAtRef = useRef(-Infinity);
  const markUser = () => {
    userRef.current = true;
    userAtRef.current = performance.now();
  };

  const transcriptKey = segments.map((s) => `${s.at}:${s.text}`).join("|");

  // New content: keep the newest line in view while following. Drop an old mark,
  // but keep one from an input event whose scroll event may still be on its way.
  useLayoutEffect(() => {
    if (performance.now() - userAtRef.current > 150) userRef.current = false;
    if (followRef.current) follow();
  }, [notes.length, transcriptKey, view]);


  // A resize or text step can move the bottom; keep following.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      // Layout can clamp scrollTop. Keep a fresh input mark until its scroll events arrive.
      if (performance.now() - userAtRef.current > 150) userRef.current = false;
      if (followRef.current) follow();
      lastTopRef.current = listRef.current?.scrollTop ?? 0;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const top = el.scrollTop;
    const previous = lastTopRef.current;
    const up = top < previous;
    const down = top > previous;
    lastTopRef.current = top;
    syncFade();
    setScrolled(top > 0);
    // A box that cannot scroll (the notes flow with the body): a clamp to 0 is never read as
    // the person scrolling up, and following is left as it is.
    if (el.scrollHeight <= el.clientHeight + 1) return;
    // With the person's mark set, a scroll with no change is the app's own move (follow()
    // records what it did): it changes nothing, at the bottom or above it.
    if (userRef.current && top === previous) return;
    // The person moving UP from the newest note: never snap, never clear the mark and
    // never re-follow, even inside the 4px "at the end" band. Without this the first 1-3px
    // step of a slow scroll up was undone (live fault from PR 487).
    const personUp = userRef.current && up;
    const atBottom = top + el.clientHeight >= el.scrollHeight - 4;
    if (atBottom) {
      // Snap and re-follow only on a down move by the person, or when the move was not the
      // person's at all (a layout change, a press on the pill).
      if (personUp) {
        followRef.current = false;
        return;
      }
      if (userRef.current && !down) return;
      followRef.current = true;
      userRef.current = false;
      // A scroll can stop 2-4px short of the end and still count as "at the end" here; the
      // pill needs the end within 1px, so finish the move to the real end while following.
      // A newest note taller than the box keeps follow()'s rule (its first line shows).
      const all = el.querySelectorAll<HTMLElement>('[data-testid="note"]');
      const last = all[all.length - 1];
      if ((!last || last.offsetHeight <= el.clientHeight) && top + el.clientHeight < el.scrollHeight - 0.5) {
        el.scrollTop = el.scrollHeight;
      }
    } else if (userRef.current) {
      followRef.current = false;
    } else if (followRef.current) {
      follow();
    }
    lastTopRef.current = el.scrollTop;
  };

  return (
    <section className="notes" data-notes aria-label={words.label} data-testid="notes">
      <h2 className="visually-hidden">{words.title}</h2>
      {saveFailed ? (
        <p className="note-save-error" role="status" data-testid="note-save-error">{words.saveFailed}</p>
      ) : null}
      <div
        ref={listRef}
        className="note-scroll"
        data-scrolled={scrolled ? "true" : "false"}
        onScroll={onScroll}
        onWheel={markUser}
        onTouchStart={markUser}
        onTouchMove={markUser}
        onPointerDown={markUser}
        onKeyDown={markUser}
        tabIndex={0}
        role="tabpanel"
        aria-label={view === "notes" ? words.label : words.everythingLabel}
        data-testid="note-scroll"
      >
        {view === "notes" ? (
          notes.length ? (
            <ul role="list" className="note-list" data-testid="note-list">
              {notes.map((n, i) => {
                const hotNote = !!n.careful;
                const stopNote = state.level === "stop" && n.modelIndex !== null && n.modelIndex === state.highlight;
                const newest = !hotNote && state.level === "ok" && i === notes.length - 1;
                const cls = ["note", "v4-in", hotNote ? "note-hot" : "", stopNote ? "note-stop-hot" : "", n.own ? "note-own" : "", newest ? "note-newest" : ""].filter(Boolean).join(" ");
                const at = n.said ? (n.said.seen === null || !startedAt ? undefined : Math.max(0, Math.round((n.said.seen - Date.parse(startedAt)) / 1000))) : n.modelIndex !== null ? times?.[n.modelIndex] : undefined;
                return (
                <li
                  key={i}
                  className={cls}
                  data-testid="note"
                >
                  {/* Designer 18:51Z: the time a note appeared, muted 16px tabular, no leading zero. */}
                  {typeof at === "number" && Number.isFinite(at) ? (
                    <span className="note-time" data-testid="note-time">
                      {formatNoteTime(at)}
                    </span>
                  ) : null}
                  <span className="note-body">
                    {n.said ? (
                      <span data-testid="note-said">
                        {theySaid}
                        {f.quote(n.text)}
                        <span className="v4-note-why">{n.said.reason.why}</span>
                      </span>
                    ) : (
                      n.text
                    )}
                    {hotNote ? (
                      <span className="v4-note-tag v4-note-tag-careful" data-testid="note-tag-careful">
                        {carefulLabel}
                      </span>
                    ) : null}
                    {stopNote ? (
                      <span className="v4-note-tag v4-note-tag-stop" data-testid="note-tag-stop">
                        {stopLabel}
                      </span>
                    ) : null}
                  </span>
                </li>
                );
              })}
            </ul>
          ) : (
            <div className="notes-empty" data-testid="notes-empty">
              {/* Clean geometric illustration: a notepad that fills itself in, with a live wave. */}
              <svg
                className="notes-empty-art"
                width="132"
                height="96"
                viewBox="0 0 132 96"
                aria-hidden="true"
                focusable="false"
              >
                <rect x="30" y="10" width="72" height="78" rx="8" className="art-sheet" />
                <rect x="42" y="26" width="36" height="5" rx="2.5" className="art-ink" />
                <rect x="42" y="40" width="48" height="5" rx="2.5" className="art-line" />
                <rect x="42" y="54" width="40" height="5" rx="2.5" className="art-line" />
                <rect x="42" y="68" width="28" height="5" rx="2.5" className="art-line" />
                <circle cx="30" cy="28" r="14" className="art-wave-bg" />
                <rect x="22" y="26" width="3" height="4" rx="1.5" className="art-wave" />
                <rect x="27" y="23" width="3" height="10" rx="1.5" className="art-wave" />
                <rect x="32" y="20" width="3" height="16" rx="1.5" className="art-wave" />
                <rect x="37" y="24" width="3" height="8" rx="1.5" className="art-wave" />
              </svg>
              <p className="notes-empty-text">{words.empty}</p>
            </div>
          )
        ) : null}
        {/* Always in the page (hidden on the Notes view) so the word-for-word rows keep one home. */}
        <TranscriptRows
          className="full-text"
          testId="full-text"
          segments={segments}
          quotes={quotes}
          voicesNote={voicesNote}
          hidden={view !== "all"}
        />
      </div>
    </section>
  );
}
