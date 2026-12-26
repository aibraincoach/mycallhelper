"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { useT } from "@/lib/i18n/react";
import styles from "./more-below.module.css";

/** Taller than one line of words at 200% on a phone, so no line is skipped. */
const OVERLAP_PX = 64;
/** As in more-below.module.css: under the pill, and the fade above it. */
const GAP_PX = 12;
const FADE_PX = 24;
/** Less than this between two buttons, and the pill waits. */
const MIN_ROOM_PX = 56;

/**
 * A fade and a "More below" pill at the bottom of the screen while `target` is still below it.
 * With `scroller`, the same at the bottom of that box: put it straight after the box, in a
 * positioned parent. A target taller than the box must be its last line, not the whole block.
 * Buttons, links and text boxes are never dimmed or covered: see `placeClear`. `over`: except on
 * My calls, where the pill may lie over a row (designer, PR 456).
 * `dock`: the height of a bar fixed to the bottom of the screen, which the pill sits on.
 * `panel`: a box on the page, as [its outside, the part inside its border]. There the fade lies inside
 * the border, in the box's own background; the border keeps its full strength.
 */
export function MoreBelow({ target, scroller, dock = 0, panel, over = false }: { target: RefObject<HTMLElement | null>; scroller?: RefObject<HTMLElement | null>; dock?: number; over?: boolean; panel?: [RefObject<HTMLElement | null>, RefObject<HTMLElement | null>] }) {
  const words = useT().pageScroll.moreBelow;
  const box = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  // null until the target is first found below the screen: where it always fits, nothing is added.
  const [shown, setShown] = useState<boolean | null>(null);

  // Designer Dec 25 (PR 406): the fade reaches from full page colour at the
  // bottom to transparent 24px above the pill's top edge: the pill's height
  // plus the 12px gap, the safe area and 24px.
  useEffect(() => {
    const setH = () => {
      const h = pill.current?.offsetHeight ?? 44;
      box.current?.style.setProperty("--pill-h", `${h}px`);
    };
    setH();
    window.addEventListener("resize", setH);
    return () => window.removeEventListener("resize", setH);
  }, [shown]);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        // Both edges from the same moment: by now the layout can have moved on, and the observer
        // says nothing more about a target that stays out of view.
        // A pixel of slack: a box can end on a fraction that no scroll reaches.
        const below = e.intersectionRatio < 0.99 && e.boundingClientRect.bottom > (e.rootBounds?.bottom ?? window.innerHeight - dock) + 1;
        setShown((was) => (below ? true : was === null ? null : false));
      },
      // Lines already scrolled past count as seen, so a fast scroll over the target can't be missed.
      { root: scroller?.current ?? null, rootMargin: scroller ? "100000px 0px 0px 0px" : `0px 0px ${-dock}px 0px`, threshold: [0, 0.99, 1] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [target, scroller, dock]);

  useLayoutEffect(() => {
    const frame = box.current;
    const button = pill.current;
    if (over || !frame || !button) return;
    const area = scroller?.current ?? null;
    const place = () => {
      placeClear(frame, button, area, dock);
      seatIfRoom(frame, button, area, dock);
      markUnder(frame, button);
      if (panel?.[0].current && panel[1].current) fadeInside(frame, panel[0].current, panel[1].current);
    };
    place();
    // Text size, language and window changes all change one of these sizes.
    const sizes = new ResizeObserver(place);
    sizes.observe(document.body);
    for (const el of [area, ...(area?.children ?? [])]) if (el) sizes.observe(el);
    document.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    return () => {
      sizes.disconnect();
      document.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  }, [scroller, panel, shown, dock, over]);

  if (shown === null) return null;

  const scrollOn = () => {
    // One screen of readable words: from under the top bar to the pill, less one line.
    const box = scroller?.current;
    const top = box ? box.getBoundingClientRect().top : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const end = pill.current?.getBoundingClientRect().top ?? window.innerHeight;
    (box ?? window).scrollBy(0, Math.max(OVERLAP_PX, end - top - OVERLAP_PX));
  };

  return (
    <div ref={box} className={styles.moreBelow} data-shown={shown} data-in-box={scroller ? "true" : undefined} style={dock ? ({ "--dock": `${dock}px` } as CSSProperties) : undefined} data-testid="more-below" aria-hidden="true">
      <button
        ref={pill}
        type="button"
        tabIndex={-1}
        className={styles.pill}
        onMouseDown={(e) => e.preventDefault()}
        onClick={scrollOn}
      >
        {words} ↓
      </button>
    </div>
  );
}

/** What a person sees of a control: a plain text link is its words, not the empty touch area around them. */
function shapeOf(el: HTMLElement): DOMRect {
  const css = getComputedStyle(el);
  const plain = el.tagName !== "INPUT" && parseFloat(css.borderTopWidth) === 0 && /^rgba.*, 0\)$/.test(css.backgroundColor);
  if (!plain || !el.textContent?.trim()) return el.getBoundingClientRect();
  const words = document.createRange();
  words.selectNodeContents(el);
  return words.getBoundingClientRect();
}

/**
 * Designer, Dec 26 (PR 450, for every screen): where a button, link or text box is cut by the edge, or
 * lies where the pill and fade would be, both stop at its top, the pill 12px above it. With no room
 * for the pill between that one and the one before, the pill waits: the cut one is the sign.
 * Where the whole page scrolls, the pill is part of the page while it is there, so it moves with the
 * button instead of chasing it. Words marked `data-pill-keep` (STOP's own, designer, issue 461) are
 * kept clear there like the one before; so is every word in `words`. In a scrolling box (`area`) it moves up from the box's bottom edge.
 */
function placeClear(frame: HTMLElement, pill: HTMLElement, area: HTMLElement | null, dock = 0, words: HTMLElement | null = null) {
  const height = pill.offsetHeight;
  const was = pill.getBoundingClientRect().top;
  const safe = area ? 0 : parseFloat(getComputedStyle(frame).getPropertyValue("--safe")) || 0;
  const edge = area ? (frame.parentElement?.getBoundingClientRect().bottom ?? 0) : window.innerHeight - dock;
  const top = area ? area.getBoundingClientRect().top : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const all = [...(area ?? document).querySelectorAll<HTMLElement>("button, a[href], input")]
    .filter((el) => !frame.contains(el) && !el.closest('[data-testid="top-bar"]') && getComputedStyle(el).visibility === "visible")
    .map(shapeOf)
    .filter((r) => r.width > 2)
    .sort((x, y) => x.top - y.top);
  const at = all.findLastIndex((r) => r.top < edge && r.bottom > edge - safe - GAP_PX - height - FADE_PX);
  let next = "rest";
  if (at >= 0) {
    const kept = [...(area ?? document).querySelectorAll("[data-pill-keep]")].map((el) => el.getBoundingClientRect().bottom).concat(words ? lineEnds(words) : []).filter((y) => y <= all[at].top + 1);
    const room = all[at].top - Math.max(top, all[at - 1]?.bottom ?? 0, ...kept);
    next = room < Math.max(MIN_ROOM_PX, height + GAP_PX) ? "wait" : "above";
    // The fade is taller than the pill: it stops short of the one before, too.
    frame.style.setProperty("--room", `${room}px`);
  }
  const moved = frame.dataset.place !== next;
  frame.dataset.place = next;
  if (next === "above" && area) {
    frame.style.bottom = `${edge - all[at].top}px`;
  } else if (next === "above") {
    frame.style.top ||= "0px";
    const off = all[at].top - frame.getBoundingClientRect().bottom;
    if (Math.abs(off) > 0.5) frame.style.top = `${parseFloat(frame.style.top) + off}px`;
  } else {
    frame.style.top = "";
    frame.style.bottom = "";
  }
  // From one side of a button to the other it fades in, rather than sliding over the button.
  if (moved && Math.abs(pill.getBoundingClientRect().top - was) > FADE_PX) frame.animate?.([{ opacity: 0 }, { opacity: 1 }], 160);
}

/** Where each line of words in `el` ends. */
function lineEnds(el: HTMLElement): number[] {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const ends: number[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (r.width > 2) ends.push(r.bottom);
  }
  return ends;
}

function fullySeen(el: HTMLElement, top: number, floor: number) {
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.top >= top - 1 && r.bottom <= floor + 1;
}

/**
 * A restored warning on a short screen: ordinary More below waits when the false-alarm
 * link leaves too little room above it. If the pill fits under that link, or under the
 * Be careful card, and covers no word or control, it sits there. The page is not scrolled.
 */
function seatIfRoom(frame: HTMLElement, pill: HTMLElement, area: HTMLElement | null, dock: number) {
  if (!document.querySelector('[data-testid="listen-connect-area"]')) return;
  const connectWords = document.querySelector<HTMLElement>('[data-testid="listen-connect-failed"], [data-testid="listen-connecting"]');
  const pillNow = pill.getBoundingClientRect();
  const overConnect = !!connectWords && pillNow.bottom > connectWords.getBoundingClientRect().top + 1 && pillNow.top < connectWords.getBoundingClientRect().bottom - 1;
  const emailLine = document.querySelector<HTMLElement>('[data-testid="stop-email-status"], [data-testid="stop-call-helper"]');
  const overEmail = !!emailLine && pillNow.bottom > emailLine.getBoundingClientRect().top + 1 && pillNow.top < emailLine.getBoundingClientRect().bottom - 1;
  if (frame.dataset.shown === "true" && frame.dataset.place !== "wait" && !overConnect && !overEmail) return;
  const floor = area ? area.getBoundingClientRect().bottom : window.innerHeight - dock;
  const top = area ? area.getBoundingClientRect().top : 0;
  const tryAgain = document.querySelector<HTMLElement>('[data-testid="connect-try-again"]');
  const goBack = document.querySelector<HTMLElement>('[data-testid="connect-go-back"]');
  const waiting = [tryAgain, goBack].filter((el): el is HTMLElement => !!el);
  if (waiting.length && waiting.every((el) => fullySeen(el, top, floor))) return;

  const card = document.querySelector<HTMLElement>(".listening .v4-stop, .listening .v4-careful");
  const anchorEl = document.querySelector<HTMLElement>('[data-testid="false-alarm"]') ?? card;
  if (!anchorEl) return;
  const height = pill.offsetHeight;
  const underTop = anchorEl.getBoundingClientRect().bottom + 4;
  const underBottom = underTop + height;
  const words = [...document.querySelectorAll<HTMLElement>('[data-testid="listen-connect-failed"], [data-testid="listen-connecting"], [data-testid="stop-email-status"], [data-testid="false-alarm"]')];
  const clear = (pillTop: number, pillBottom: number) => {
    if (pillBottom > floor + 1 || pillTop < top - 1) return false;
    const blocker = [...document.querySelectorAll<HTMLElement>("button, a[href]")].find((el) => {
      if (frame.contains(el) || el.closest('[data-testid="top-bar"]')) return false;
      const r = shapeOf(el);
      return r.width > 2 && r.bottom > pillTop + 1 && r.top < pillBottom - 1;
    });
    if (blocker) return false;
    return !words.some((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom > pillTop + 1 && r.top < pillBottom - 1;
    });
  };
  if (clear(underTop, underBottom)) {
    seatPill(frame, pill, area, dock, underBottom);
    return;
  }
  // The gap under the warning is too short: sit just above the connect card, clear of its words.
  if (!connectWords) return;
  const aboveBottom = connectWords.getBoundingClientRect().top - 4;
  const aboveTop = aboveBottom - height;
  if (clear(aboveTop, aboveBottom)) seatPill(frame, pill, area, dock, aboveBottom);
}

function seatPill(frame: HTMLElement, pill: HTMLElement, area: HTMLElement | null, dock: number, pillBottom: number) {
  frame.dataset.place = "seat";
  const floor = area ? area.getBoundingClientRect().bottom : window.innerHeight - dock;
  const edge = area ? (frame.parentElement?.getBoundingClientRect().bottom ?? floor) : window.innerHeight - dock;
  const frameBottom = pillBottom + (parseFloat(getComputedStyle(frame).paddingBottom) || 0);
  if (area) {
    frame.style.top = "";
    frame.style.bottom = `${edge - frameBottom}px`;
  } else {
    frame.style.bottom = "";
    frame.style.top = `${parseFloat(frame.style.top || "0") + (pillBottom - pill.getBoundingClientRect().bottom)}px`;
  }
}

/** Whole pill on the warning card: no edge. Any part on the page: the edge and the page fade. */
function markUnder(frame: HTMLElement, pill: HTMLElement) {
  const card = document.querySelector<HTMLElement>(".listening .v4-stop, .listening .v4-careful");
  if (!card) {
    delete frame.dataset.under;
    return;
  }
  frame.dataset.under = pill.getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom + 1 ? "card" : "page";
}

/** Cuts the page's fade off at the box's top edge, and shows the box's own fade inside its border. */
function fadeInside(frame: HTMLElement, outside: HTMLElement, inside: HTMLElement) {
  const f = frame.getBoundingClientRect();
  const fadeTop = f.bottom - parseFloat(getComputedStyle(frame, "::before").height);
  const css = getComputedStyle(inside);
  const line = parseFloat(css.borderTopWidth) || 0;
  const b = inside.getBoundingClientRect();
  const round = Math.max(0, (parseFloat(css.borderTopLeftRadius) || 0) - line);
  const edges = [b.top + line - fadeTop, f.right - b.right + line, f.bottom - b.bottom + line, b.left + line - f.left];
  frame.dataset.panel = "true";
  frame.style.setProperty("--panel-fade", css.backgroundColor);
  frame.style.setProperty("--panel-clip", `inset(${edges.map((e) => `${e}px`).join(" ")} round ${round}px)`);
  frame.style.setProperty("--page-clip", `inset(0 0 ${Math.max(0, f.bottom - outside.getBoundingClientRect().top)}px 0)`);
}

/**
 * The same pill for a call's cards other than STOP, where notes follow the card (designer, Dec 26,
 * issue 444): "More below" while card words are past the bottom edge, else "Notes below" while
 * there is a note and the end of the newest one doesn't show (designer, issue 465). One pill at a time, never over a button. `bar` is given when it follows the card and the whole page scrolls.
 */
export function CardBelow({ scroller, end, bar }: Record<"scroller" | "end", RefObject<HTMLElement | null>> & { bar?: RefObject<HTMLElement | null> }) {
  const words = useT().pageScroll;
  const box = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const [kind, setKind] = useState<"card" | "notes" | null>(null);
  // Fading out, it keeps the words it had.
  const [label, setLabel] = useState<"card" | "notes">("card");

  useLayoutEffect(() => {
    const area = scroller.current;
    if (!area) return;
    let frame = 0;
    let resized = true;
    const measure = () => {
      frame = 0;
      if (resized && !bar) flowNotes(area);
      resized = false;
      box.current?.style.setProperty("--pill-h", `${pill.current?.offsetHeight ?? 44}px`);
      const floor = bar ? window.innerHeight : Math.min(area.getBoundingClientRect().bottom, window.innerHeight);
      const last = (bar ?? end).current?.getBoundingClientRect().bottom ?? 0;
      const note = newestNote(area);
      const next = last > floor + 1 ? "card" : note && noteEnd(note) > floor + 1 ? "notes" : null;
      setKind(next);
      if (next) setLabel(next);
      // The card's words all show then: "Notes below" waits rather than lie on them over a cut button.
      const card = next === "notes" ? area.querySelector<HTMLElement>('[data-testid="advice"]') : null;
      if (box.current && pill.current) placeClear(box.current, pill.current, bar ? null : area, 0, card);
    };
    const soon = () => {
      frame ||= requestAnimationFrame(measure);
    };
    const changed = () => {
      resized = true;
      soon();
    };
    measure();
    const sizes = new ResizeObserver(changed);
    const watchSizes = () => {
      sizes.disconnect();
      sizes.observe(area);
      for (const child of area.children) sizes.observe(child);
    };
    watchSizes();
    const content = new MutationObserver(() => {
      watchSizes();
      changed();
    });
    content.observe(area, { childList: true, subtree: true });
    document.addEventListener("scroll", soon, { capture: true, passive: true });
    window.addEventListener("resize", changed);
    return () => {
      cancelAnimationFrame(frame);
      delete area.dataset.notesFlow;
      sizes.disconnect();
      content.disconnect();
      document.removeEventListener("scroll", soon, { capture: true });
      window.removeEventListener("resize", changed);
    };
  }, [scroller, end, bar]);

  const press = () => {
    const area = scroller.current;
    if (!area) return;
    const note = newestNote(area);
    if (kind === "notes" && note) {
      const room = bar ? window.innerHeight : area.clientHeight;
      const start = bar ? parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0 : area.getBoundingClientRect().top;
      const tall = note.offsetHeight > room;
      // A note taller than the view: from its first line, then on to its end.
      if (!tall || note.getBoundingClientRect().top > start + 1) return note.scrollIntoView({ block: tall ? "start" : "nearest" });
    }
    const top = bar ? parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0 : area.getBoundingClientRect().top;
    const seen = (pill.current?.getBoundingClientRect().top ?? window.innerHeight) - top;
    (bar ? window : area).scrollBy(0, Math.max(OVERLAP_PX, seen - OVERLAP_PX));
  };

  return (
    <div ref={box} className={styles.moreBelow} data-shown={kind !== null} data-kind={label} data-in-box={bar ? undefined : "true"} data-testid="more-below" aria-hidden="true">
      <button ref={pill} type="button" tabIndex={-1} className={styles.pill} onMouseDown={(e) => e.preventDefault()} onClick={press}>
        {label === "notes" ? words.notesBelow : words.moreBelow} ↓
      </button>
    </div>
  );
}

/**
 * Notes scroll in a box of their own that takes the room the card leaves. Where that is less than
 * the newest note needs, they join the card's scroll instead, where "Notes below" leads to all of it. Decided afresh each time, with the scroll position kept.
 */
function flowNotes(area: HTMLElement) {
  const at = area.scrollTop;
  delete area.dataset.notesFlow;
  const note = newestNote(area);
  const own = note?.closest<HTMLElement>('[data-testid="note-scroll"]');
  if (note && own && own.clientHeight + 1 < note.offsetHeight) area.dataset.notesFlow = "on";
  if (area.scrollTop !== at) area.scrollTop = at;
}

function newestNote(area: HTMLElement): HTMLElement | null {
  const all = area.querySelectorAll<HTMLElement>('[data-testid="note"]');
  return all[all.length - 1] ?? null;
}

/** Where the note ends, or the notes' own scrolling box if it cuts the note first. */
function noteEnd(note: HTMLElement): number {
  const own = note.closest<HTMLElement>('[data-testid="note-scroll"]');
  const end = note.getBoundingClientRect().bottom;
  return own && getComputedStyle(own).overflowY !== "visible" ? Math.min(end, own.getBoundingClientRect().bottom) : end;
}
