"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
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
