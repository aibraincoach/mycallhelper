"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useT } from "@/lib/i18n/react";
import styles from "./more-below.module.css";

/** Taller than one line of words at 200% on a phone, so no line is skipped. */
const OVERLAP_PX = 64;

/**
 * A fade and a "More below" pill at the bottom of the screen while `target` is still below it.
 * With `scroller`, the same at the bottom of that box: put it straight after the box, in a
 * positioned parent. A target taller than the box must be its last line, not the whole block.
 */
export function MoreBelow({ target, scroller, avoid }: { target: RefObject<HTMLElement | null>; scroller?: RefObject<HTMLElement | null>; avoid?: RefObject<HTMLElement | null>[] }) {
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
        const below = e.intersectionRatio < 0.99 && e.boundingClientRect.bottom > (e.rootBounds?.bottom ?? window.innerHeight) + 1;
        setShown((was) => (below ? true : was === null ? null : false));
      },
      // Lines already scrolled past count as seen, so a fast scroll over the target can't be missed.
      { root: scroller?.current ?? null, rootMargin: scroller ? "100000px 0px 0px 0px" : "0px", threshold: [0, 0.99, 1] },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [target, scroller]);

  // Designer (404): the pill waits while it would cover one of the avoided links. The
  // fixed pill is compared with their real rects on scroll, resize, fonts and every show
  // flip; data-avoided hides pill and fade exactly like shown=false, without touching the
  // observer state, so the pill comes back by itself once the scroll clears the links.
  useEffect(() => {
    if (!avoid?.length) return;
    const frame = box.current;
    let dead = false;
    const check = () => {
      if (dead) return;
      const p = pill.current?.getBoundingClientRect();
      const hit =
        !!p &&
        p.width > 0 &&
        avoid.some((r) => {
          const b = r.current?.getBoundingClientRect();
          return !!b && b.width > 0 && b.bottom > p.top && b.top < p.bottom && b.right > p.left && b.left < p.right;
        });
      if (frame) frame.dataset.avoided = hit ? "true" : "false";
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    document.fonts?.ready.then(check).catch(() => {});
    // Text size, contrast or language changes move the links; like
    // components/useBarFit.ts, watch html and re-check after two frames.
    const later = () =>
      requestAnimationFrame(() => requestAnimationFrame(() => check()));
    const settings = new MutationObserver(later);
    settings.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-text-step", "data-contrast", "lang"],
    });
    return () => {
      dead = true;
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      settings.disconnect();
    };
  }, [avoid, shown]);

  if (shown === null) return null;

  const scrollOn = () => {
    // One screen of readable words: from under the top bar to the pill, less one line.
    const box = scroller?.current;
    const top = box ? box.getBoundingClientRect().top : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const end = pill.current?.getBoundingClientRect().top ?? window.innerHeight;
    (box ?? window).scrollBy(0, Math.max(OVERLAP_PX, end - top - OVERLAP_PX));
  };

  return (
    <div ref={box} className={styles.moreBelow} data-shown={shown} data-in-box={scroller ? "true" : undefined} data-testid="more-below" aria-hidden="true">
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
