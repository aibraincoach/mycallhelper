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
 * With `buttons` (for a page that scrolls as a whole; keep the array stable), the page's own buttons,
 * links and text boxes are never dimmed or covered: see the effect that places it.
 * `dock`: the height of a bar fixed to the bottom of the screen, which the pill sits on.
 * `panel`: a box on the page, as [its outside, the part inside its border]. There the fade lies inside
 * the border, in the box's own background; the border keeps its full strength.
 */
export function MoreBelow({ target, scroller, buttons, dock = 0, panel }: { target: RefObject<HTMLElement | null>; scroller?: RefObject<HTMLElement | null>; buttons?: RefObject<HTMLElement | null>[]; dock?: number; panel?: [RefObject<HTMLElement | null>, RefObject<HTMLElement | null>] }) {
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

  // Designer, Dec 26 (PR 450): where a button is cut by the screen's edge, or lies where the pill and
  // fade would be, both stop 12px above and at that button's top edge. There they are part of the
  // page, so they scroll with the button instead of chasing it. With no room for the pill between
  // that button and the one before it, the pill waits: the cut button is the sign.
  useLayoutEffect(() => {
    const frame = box.current;
    const button = pill.current;
    if (!buttons?.length || !frame || !button) return;
    const place = () => {
      const height = button.offsetHeight;
      const before = button.getBoundingClientRect().top;
      const safe = parseFloat(getComputedStyle(frame).getPropertyValue("--safe")) || 0;
      const edge = window.innerHeight - dock;
      const fadeTop = edge - safe - GAP_PX - height - FADE_PX;
      const all = buttons
        .map((r) => r.current?.getBoundingClientRect())
        .filter((r): r is DOMRect => !!r && r.width > 0)
        .sort((x, y) => x.top - y.top);
      const at = all.findLastIndex((r) => r.top < edge && r.bottom > fadeTop);
      let next = "rest";
      if (at >= 0) {
        const bar = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
        const above = Math.max(bar, all[at - 1]?.bottom ?? 0);
        const room = all[at].top - above;
        next = room < Math.max(MIN_ROOM_PX, height + GAP_PX) ? "wait" : "above";
        // The fade is taller than the pill: it stops short of the box or button before, too.
        frame.style.setProperty("--room", `${room}px`);
      }
      const moved = frame.dataset.place !== next;
      frame.dataset.place = next;
      if (next === "above") {
        frame.style.top ||= "0px";
        const off = all[at].top - frame.getBoundingClientRect().bottom;
        if (Math.abs(off) > 0.5) frame.style.top = `${parseFloat(frame.style.top) + off}px`;
      } else {
        frame.style.top = "";
      }
      if (panel?.[0].current && panel[1].current) fadeInside(frame, panel[0].current, panel[1].current);
      // From one side of a button to the other it fades in, rather than sliding over the button.
      if (moved && Math.abs(button.getBoundingClientRect().top - before) > FADE_PX) frame.animate?.([{ opacity: 0 }, { opacity: 1 }], 160);
    };
    place();
    // Text size, language and window changes all change one of these sizes.
    const sizes = new ResizeObserver(place);
    sizes.observe(document.body);
    for (const r of buttons) if (r.current) sizes.observe(r.current);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      sizes.disconnect();
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [buttons, panel, shown, dock]);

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
 * there is a note and the newest one doesn't show. One pill at a time, and "Notes below" never
 * lies over a button. `bar` is given when it follows the card and the whole page scrolls.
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
      const next = last > floor + 1 ? "card" : note && noteTop(note) >= floor - 1 && !coversButton(pill.current) ? "notes" : null;
      setKind(next);
      if (next) setLabel(next);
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
      note.scrollIntoView({ block: note.offsetHeight > room ? "start" : "nearest" });
      return;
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

/** Room beside the pill, so its two wordings, a little apart in width, get the same answer. */
const PILL_SIDE_PX = 24;

/** Would the pill, where it is or would be, lie over another button or link of the call screen? */
function coversButton(pill: HTMLElement | null): boolean {
  if (!pill) return false;
  const p = pill.getBoundingClientRect();
  return [...document.querySelectorAll<HTMLElement>("[data-listening-body] :is(button, a), .listen-bar :is(button, a)")].some((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.left < p.right + PILL_SIDE_PX && r.right > p.left - PILL_SIDE_PX && r.top < p.bottom && r.bottom > p.top;
  });
}

/**
 * Notes scroll in a box of their own that takes the room the card leaves. Where that is less than
 * two lines of a note, they join the card's scroll instead: squeezed to nothing, they could never
 * be read. Decided afresh each time, with the scroll position kept.
 */
function flowNotes(area: HTMLElement) {
  const at = area.scrollTop;
  delete area.dataset.notesFlow;
  const note = newestNote(area);
  const own = note?.closest<HTMLElement>('[data-testid="note-scroll"]');
  if (note && own && own.clientHeight < Math.min(note.offsetHeight, 2 * parseFloat(getComputedStyle(note).lineHeight) || 48)) area.dataset.notesFlow = "on";
  if (area.scrollTop !== at) area.scrollTop = at;
}

function newestNote(area: HTMLElement): HTMLElement | null {
  const all = area.querySelectorAll<HTMLElement>('[data-testid="note"]');
  return all[all.length - 1] ?? null;
}

/** Where the note starts to show: the notes can scroll in a box of their own, which may itself be below. */
function noteTop(note: HTMLElement): number {
  const own = note.closest<HTMLElement>('[data-testid="note-scroll"]');
  return Math.max(note.getBoundingClientRect().top, own?.getBoundingClientRect().top ?? 0);
}
