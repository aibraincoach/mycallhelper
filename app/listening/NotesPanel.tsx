"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { shownNotes, type LevelState } from "@/lib/listening/level";
import { usePhoneBigText } from "@/lib/listening/use-phone-big-text";
import { useT } from "@/lib/i18n/react";
import { formatNoteTime } from "@/lib/listening/top-bar-store";

// The Notes panel (packet §0 rule 4, §4.4). Notes stick to the newest line;
// if the person scrolls up, the panel stops following and "Jump to newest"
// appears until they tap it. Older lines fade at the top edge. The tab switch
// shows the word-for-word text; on phones at 175%+ during a warning the
// switch is hidden (CSS) and the Notes view is forced.

type Props = {
  state: LevelState;
  /** Word-for-word text so far, including the turn still being spoken. */
  fullText: string;
  /** Issue 242: seconds from the call start for each model note, aligned with its index. */
  times?: number[];
  /** Slice 250: the live tail (last finished turns plus the turn being spoken). */
  liveLines?: string[];
};

export function NotesPanel({ state, fullText, times, liveLines = [] }: Props) {
  const words = useT().listening.notes;
  const [tab, setTab] = useState<"notes" | "all">("notes");
  const listRef = useRef<HTMLDivElement | null>(null);
  const liveRef = useRef<HTMLDivElement | null>(null);
  const followRef = useRef(true);
  const [following, setFollowing] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const notes = shownNotes(state);
  const warning = state.level !== "ok";

  // Packet §4.4: on phones at 175%+ during a warning the switch is hidden and
  // the Notes view stays; it comes back when the state returns to calm.
  const phoneBig = usePhoneBigText();
  const tabsHidden = warning && phoneBig;
  // Slice 25 (issue 104): the tabs control the scroll area, which is their tab panel.
  const tabIds = useId();
  const view = tabsHidden ? "notes" : tab;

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
  };

  // New content: keep the newest line in view while following.
  useLayoutEffect(() => {
    if (followRef.current) follow();
  }, [notes.length, fullText, view]);

  // Slice 250: the live strip sticks to its own newest line. Instant jumps
  // only (no smooth scrolling, no animation), so there is no flicker and
  // reduced motion needs no exception.
  useLayoutEffect(() => {
    const el = liveRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [liveLines]);

  // A resize or text step can move the bottom; keep following.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (followRef.current) follow();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);

  // Only the person can stop the following: layout changes (new notes, a
  // drop step, a text step) also fire scroll events, and those must never
  // count as "scrolled up to read".
  const userRef = useRef(false);
  const markUser = () => {
    userRef.current = true;
  };

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    setScrolled(el.scrollTop > 0);
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    if (atBottom) {
      followRef.current = true;
      setFollowing(true);
    } else if (userRef.current) {
      followRef.current = false;
      setFollowing(false);
    } else if (followRef.current) {
      follow();
    }
  };

  const jump = () => {
    userRef.current = false;
    followRef.current = true;
    setFollowing(true);
    follow();
  };

  return (
    <section className="notes" data-notes aria-label={words.label} data-testid="notes">
      <div className="notes-head" role="tablist" data-testid="notes-tabs" hidden={tabsHidden}>
        {/* Large-print look (designer, PR 176): no visible "Notes" title; the tabs say it. The
            heading stays for screen readers. */}
        <h2 className="visually-hidden">{words.title}</h2>
        <div className="notes-switch">
          <button
            type="button"
            role="tab"
            id={`${tabIds}-notes`}
            aria-controls={`${tabIds}-panel`}
            aria-selected={view === "notes"}
            className={view === "notes" ? "tab-pill tab-pill-active" : "tab-pill"}
            onClick={() => setTab("notes")}
          >
            {words.tabNotes}
          </button>
          <button
            type="button"
            role="tab"
            id={`${tabIds}-all`}
            aria-controls={`${tabIds}-panel`}
            aria-selected={view === "all"}
            className={view === "all" ? "tab-pill tab-pill-active" : "tab-pill"}
            onClick={() => setTab("all")}
          >
            {words.tabEverything}
          </button>
        </div>
      </div>
      {view === "notes" && liveLines.length ? (
        <div ref={liveRef} className="live-strip" role="log" aria-label={words.tabEverything} data-testid="live-strip">
          {liveLines.map((line, i) => (
            <p key={i} className="live-line" data-testid="live-line">
              {line}
            </p>
          ))}
        </div>
      ) : null}
      <div
        ref={listRef}
        className="note-scroll"
        data-scrolled={scrolled ? "true" : "false"}
        onScroll={onScroll}
        onWheel={markUser}
        onTouchStart={markUser}
        onPointerDown={markUser}
        onKeyDown={markUser}
        tabIndex={0}
        // Slice 25 (issue 104): the tabs' panel, named by the selected tab; a named group
        // when the tabs are hidden (a warning on a phone at big text).
        id={`${tabIds}-panel`}
        role={tabsHidden ? "group" : "tabpanel"}
        aria-labelledby={tabsHidden ? undefined : `${tabIds}-${view === "notes" ? "notes" : "all"}`}
        aria-label={tabsHidden ? (view === "notes" ? words.label : words.everythingLabel) : undefined}
        data-testid="note-scroll"
      >
        {view === "notes" ? (
          notes.length ? (
            <ul className="note-list" data-testid="note-list">
              {notes.map((n, i) => {
                const hot = state.level === "careful" && n.modelIndex !== null && n.modelIndex === state.highlight;
                // Warm boards: the newest note in calm sits on the olive wash, in ink and bold.
                const newest = !hot && state.level === "ok" && i === notes.length - 1;
                const cls = ["note", hot ? "note-hot" : "", n.own ? "note-own" : "", newest ? "note-newest" : ""].filter(Boolean).join(" ");
                const at = n.modelIndex !== null ? times?.[n.modelIndex] : undefined;
                return (
                <li
                  key={i}
                  className={cls}
                  data-testid="note"
                >
                  {/* Warm boards (issue 242): the time a note appeared, mm:ss from the call start. */}
                  {typeof at === "number" && Number.isFinite(at) ? (
                    <span className="note-time" data-testid="note-time">
                      {formatNoteTime(at)}
                    </span>
                  ) : null}
                  {n.text}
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
        {/* Always in the page (hidden on the Notes tab) so the word-for-word text keeps one home. */}
        <p className="full-text" data-testid="full-text" hidden={view !== "all"}>
          {fullText}
        </p>
      </div>
      {!following ? (
        <button type="button" className="button jump-newest" onClick={jump} data-testid="jump-newest">
          {words.jumpToNewest}
        </button>
      ) : null}
    </section>
  );
}
