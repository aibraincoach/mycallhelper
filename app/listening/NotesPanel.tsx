"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { shownNotes, type LevelState } from "@/lib/listening/level";
import { useT } from "@/lib/i18n/react";
import { formatNoteTime } from "@/lib/listening/top-bar-store";
import { NoteRow } from "@/components/v5/NoteRow";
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
  newestFirst?: boolean;
  visibleProblem?: string | null;
};

export function NotesPanel({ state, segments, quotes, voicesNote, times, view, startedAt, saveFailed, newestFirst = false, visibleProblem }: Props) {
  const words = useT().listening.notes;
  const { title: carefulLabel, theySaid } = useT().listening.advice.careful;
  const f = useT().format;
  const stopLabel = useT().listening.v4.stop.word;
  const listRef = useRef<HTMLDivElement | null>(null);
  const followRef = useRef(true);
  const outerFollowRef = useRef(false);
  const outerTopRef = useRef(0);
  /** The scrollTop the last onScroll saw (after any snap or follow), to tell up from down. */
  const lastTopRef = useRef(0);
  const [scrolled, setScrolled] = useState(false);
  const notes = shownNotes(state);

  useLayoutEffect(() => {
    const panel = listRef.current;
    const newest = panel?.querySelector<HTMLElement>('[data-newest="true"]');
    if (!panel || !newest) return;
    const update = () => {
      const column=panel.closest<HTMLElement>(".v5-notes-column")!;
      const required=[...column.children].filter(el=>!el.matches(".notes")).reduce((sum,el)=>sum+el.getBoundingClientRect().height,0)+newest.offsetHeight+32;
      const body=column.closest<HTMLElement>("[data-listening-body]")!;
      const status=body.querySelector(".v5-status-column")!.getBoundingClientRect();
      const narrow=window.innerWidth<600;
      const available=body.clientHeight-status.height-24;
      column.dataset.notesFlow=String(narrow && available<required);
      panel.closest<HTMLElement>(".notes")?.style.setProperty("--v5-newest-note-height", `${newest.offsetHeight}px`);
    };
    const observer = new ResizeObserver(update);
    observer.observe(newest);
    observer.observe(panel.closest("[data-listening-body]")!);
    update();
    return () => {
      observer.disconnect();
      panel.closest<HTMLElement>(".notes")?.style.removeProperty("--v5-newest-note-height");
    };
  }, [notes.length, state.level, view]);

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
    const last = el.querySelector<HTMLElement>('[data-newest="true"]');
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
    if (getComputedStyle(el).overflowY === "visible") {
      const body = el.closest<HTMLElement>("[data-listening-body]");
      if (body && outerFollowRef.current) {
        body.scrollTop = body.scrollHeight;
        outerTopRef.current = body.scrollTop;
      }
      return;
    }
    // Designer ruling 18:14Z: when the newest note is taller than the panel
    // (320x500 at 200%), show it from its FIRST line — the older notes above give way —
    // instead of scrolling to its end. Shorter notes still stick to the newest line.
    const last = el.querySelector<HTMLElement>('[data-newest="true"]');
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
  const userIdle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastUserMove = useRef<{ owner: HTMLElement; down: boolean; atEnd: boolean; top: number } | null>(null);
  const clearUser = () => {
    if (userIdle.current !== null) clearTimeout(userIdle.current);
    userIdle.current = null;
    userRef.current = false;
    lastUserMove.current = null;
  };
  const endUser = () => {
    const move = lastUserMove.current;
    clearUser();
    if (!move || !move.down || move.owner.scrollTop < move.top - 1 || (!move.atEnd && move.owner.scrollHeight - move.owner.clientHeight - move.owner.scrollTop > 4)) return;
    followRef.current = true;
    if (move.owner !== listRef.current) outerFollowRef.current = true;
    follow();
  };
  const markUser = () => {
    userRef.current = true;
    if (userIdle.current !== null) clearTimeout(userIdle.current);
    userIdle.current = setTimeout(endUser, 150);
  };
  const recordUserMove = (owner: HTMLElement, down: boolean) => {
    markUser();
    lastUserMove.current = { owner, down, top: owner.scrollTop, atEnd: owner.scrollHeight - owner.clientHeight - owner.scrollTop <= 4 };
    followRef.current = false;
    if (owner !== listRef.current) outerFollowRef.current = false;
  };

  useLayoutEffect(() => {
    outerFollowRef.current = false;
    clearUser();
  }, [state.level, view, visibleProblem]);

  useEffect(() => {
    const panel = listRef.current;
    const body = panel?.closest<HTMLElement>("[data-listening-body]");
    if (!panel || !body) return;
    const markOuter = () => {
      if (getComputedStyle(panel).overflowY === "visible") markUser();
    };
    const onOuterScroll = () => {
      const top = body.scrollTop;
      const previous = outerTopRef.current;
      outerTopRef.current = top;
      if (getComputedStyle(panel).overflowY !== "visible" || !userRef.current || top === previous) return;
      recordUserMove(body, top > previous);
    };
    const inputs = ["wheel", "touchmove", "keydown", "pointerdown"];
    for (const input of inputs) body.addEventListener(input, markOuter, { passive: true });
    body.addEventListener("scroll", onOuterScroll, { passive: true });
    body.addEventListener("scrollend", endUser);
    panel.addEventListener("scrollend", endUser);
    return () => {
      for (const input of inputs) body.removeEventListener(input, markOuter);
      body.removeEventListener("scroll", onOuterScroll);
      body.removeEventListener("scrollend", endUser);
      panel.removeEventListener("scrollend", endUser);
      clearUser();
    };
  }, [view]);

  const transcriptKey = segments.map((s) => `${s.at}:${s.text}`).join("|");

  // New content: keep the newest line in view while following. Drop an old mark,
  // but keep one from an input event whose scroll event may still be on its way.
  useLayoutEffect(() => {
    if (followRef.current) follow();
  }, [notes.length, transcriptKey, view]);


  // A resize or text step can move the bottom; keep following.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      // Layout can clamp scrollTop. Never confuse it with a new gesture.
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
    const down = top > previous;
    lastTopRef.current = top;
    syncFade();
    setScrolled(top > 0);
    // A box that cannot scroll (the notes flow with the body): a clamp to 0 is never read as
    // the person scrolling up, and following is left as it is.
    if (el.scrollHeight <= el.clientHeight + 1) return;
    // With the person's mark set, a scroll with no change is the app's own move (follow()
    // records what it did): it changes nothing, at the bottom or above it.
    // Issue 487: the first 1–3px upward is deliberate and must never be snapped back.
    if (userRef.current) {
      if (top !== previous) recordUserMove(el, down);
      return;
    }
    const atBottom = top + el.clientHeight >= el.scrollHeight - 4;
    if (atBottom) {
      followRef.current = true;
      const last = el.querySelector<HTMLElement>('[data-newest="true"]');
      if ((!last || last.offsetHeight <= el.clientHeight) && top + el.clientHeight < el.scrollHeight - 0.5) {
        el.scrollTop = el.scrollHeight;
      }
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
              {(newestFirst ? [notes.length-1,...notes.slice(0,-1).map((_,i)=>i)] : notes.map((_,i)=>i)).map(i => {
                const n = notes[i];
                const hotNote = !!n.careful;
                const stopNote = state.level === "stop" && n.modelIndex !== null && n.modelIndex === state.highlight;
                const newest = i === notes.length - 1;
                const cls = ["note", "v4-in", hotNote ? "note-hot" : "", stopNote ? "note-stop-hot" : "", n.own ? "note-own" : "", newest ? "note-newest" : ""].filter(Boolean).join(" ");
                const at = n.said ? (n.said.seen === null || !startedAt ? undefined : Math.max(0, Math.round((n.said.seen - Date.parse(startedAt)) / 1000))) : n.modelIndex !== null ? times?.[n.modelIndex] : undefined;
                const time = typeof at === "number" && Number.isFinite(at) ? formatNoteTime(at) : "";
                return (
                  <NoteRow key={i} className={cls} data-testid="note" time={time} newest={newest}
                    warning={stopNote ? { tone: "stop", label: stopLabel } : hotNote ? { tone: "careful", label: carefulLabel } : undefined}>
                    {n.said ? (
                      <span data-testid="note-said">
                        {theySaid}{f.quote(n.text)}
                        <span className="v5-note-why">{n.said.reason.why}</span>
                      </span>
                    ) : n.text}
                  </NoteRow>
                );
              })}
            </ul>
          ) : (
            <div className="notes-empty" data-testid="notes-empty">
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
