"use client";

import { useEffect, useLayoutEffect, useState, type DependencyList, type RefObject } from "react";

/**
 * How words share the screen with a button bar (designer, Dec 25, issues 406 and 413):
 * - fits: every word shows above the pinned bar.
 * - pinned: they don't, so the words scroll above the pinned bar, with the More below pill.
 * - unpinned: pinning would leave fewer than three lines above the pill, so the bar follows
 *   the words and the page scrolls, with the pill.
 * Decided by measuring, never by a list of sizes or languages.
 */
export type BarFit = "fits" | "pinned" | "unpinned";

const MIN_LINES = 3;
/** The pill's gap to the bar, and the rest of its height around one line of its words. */
const PILL_GAP_PX = 12;
const PILL_PAD_PX = 19;
/** Un-pinned, the page scrolls and the browser's own bars slide away: that is not a new screen. */
const BROWSER_BAR_PX = 120;

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** Whole lines of text inside `el` that end between `top` and `bottom`. */
function linesBetween(el: HTMLElement, top: number, bottom: number): number {
  const seen: DOMRect[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects())
      if (r.width > 1 && r.top >= top - 1 && r.bottom <= bottom + 0.5) seen.push(r);
  }
  // Words side by side are one line, whatever their sizes ("STOP" and "Hang up now.").
  let lines = 0;
  let last: DOMRect | null = null;
  for (const r of seen.sort((a, b) => a.bottom - b.bottom)) {
    if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) lines += 1;
    last = r;
  }
  return lines;
}

/**
 * Writes `data-bar-fit` on `layout`; the page's CSS lays out each of the three.
 * `scroller` holds the words above the bar; `words` is the part whose lines are counted.
 * `end` marks where the words end, for a box that holds more than them (a call's notes);
 * without it, everything in the box has to fit. `bar`, for a screen that sometimes has none:
 * with no bar there is nothing to un-pin.
 */
export function useBarFit(
  { layout, scroller, words, end, bar }: Record<"layout" | "scroller" | "words", RefObject<HTMLElement | null>> &
    Partial<Record<"end" | "bar", RefObject<HTMLElement | null>>>,
  deps: DependencyList = [],
): BarFit {
  const [fit, setFit] = useState<BarFit>("fits");

  useIsoLayoutEffect(() => {
    const root = layout.current;
    const box = scroller.current;
    const text = words.current;
    if (!root || !box || !text) return setFit("fits");
    const html = document.documentElement;

    const measure = () => {
      const pageY = window.scrollY;
      const boxY = box.scrollTop;
      const hides = () =>
        end?.current
          ? end.current.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom + 1
          : box.scrollHeight - box.clientHeight > 1;
      let next: BarFit = "fits";
      root.dataset.barFit = next;
      box.scrollTop = 0;
      if (hides()) {
        root.dataset.barFit = next = "pinned";
        const scale = parseFloat(getComputedStyle(html).getPropertyValue("--text-scale")) || 1;
        const pill = Math.max(44, Math.min(16 * scale, 20) * 1.2 + PILL_PAD_PX) + PILL_GAP_PX;
        const area = box.getBoundingClientRect();
        const canUnpin = !bar || !!bar.current;
        if (canUnpin && linesBetween(text, area.top, area.bottom - pill) < MIN_LINES) root.dataset.barFit = next = "unpinned";
      }
      // For a page whose words are narrower than the screen: where the pill and its fade go.
      const at = text.getBoundingClientRect();
      root.style.setProperty("--words-left", `${at.left}px`);
      root.style.setProperty("--words-width", `${at.width}px`);
      // Measuring must not move what the person is reading.
      box.scrollTop = boxY;
      if (window.scrollY !== pageY) window.scrollTo({ top: pageY, behavior: "instant" });
      setFit(next);
    };

    let width = html.clientWidth;
    let height = window.innerHeight;
    const onResize = () => {
      const small = html.clientWidth === width && Math.abs(window.innerHeight - height) < BROWSER_BAR_PX;
      if (small && root.dataset.barFit === "unpinned") return;
      width = html.clientWidth;
      height = window.innerHeight;
      measure();
    };
    measure();
    // Text size, language and fonts change the size of the words.
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    // The bar can grow with the text while the words, at their cap, stay the same size.
    const settings = new MutationObserver(measure);
    settings.observe(html, { attributes: true, attributeFilter: ["data-text-step", "data-contrast", "lang"] });
    window.addEventListener("resize", onResize);
    return () => {
      delete root.dataset.barFit;
      observer.disconnect();
      settings.disconnect();
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable; the caller names what changes the bar
  }, deps);

  return fit;
}
