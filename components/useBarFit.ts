"use client";

import { shortLargePage } from "./v5/usePinnedDock";
import { useEffect, useLayoutEffect, useRef, useState, type DependencyList, type RefObject } from "react";

/**
 * How words share the screen with a button bar (designer, Dec 25, issues 406 and 413):
 * - fits: every word shows above the pinned bar.
 * - pinned: they don't, so the words scroll above the pinned bar, with the More below pill.
 * - split: with both buttons pinned, fewer than three lines would show above the pill, so only the
 *   first stays pinned and the second follows the words (start page only, see `lead`).
 * - unpinned: pinning would leave fewer than three lines above the pill, so the bar follows
 *   the words and the page scrolls, with the pill.
 * Decided by measuring, never by a list of sizes or languages.
 */
export type BarFit = "fits" | "pinned" | "split" | "unpinned";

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
 * with no bar there is nothing to un-pin. `lead`, for a page that has a split state: the words
 * before the button that moves, the only lines counted there.
 * `strip`, for the call screen: the live words are part of the pinned bar (designer, issue 250). Where
 * too few lines would show, `data-strip` on `layout` goes from 2 lines to 1, then to "flow": it leaves
 * the bar for the scroll. Only then is the bar itself un-pinned.
 * A button or link with `data-fit-key` keeps keyboard focus when a new state moves it.
 */
export function useBarFit(
  { layout, scroller, words, end, bar, lead, strip = false, spareDate = false, pageDock = false, prepareBar }: Record<"layout" | "scroller" | "words", RefObject<HTMLElement | null>> &
    Partial<Record<"end" | "bar" | "lead", RefObject<HTMLElement | null>>> & { strip?: boolean; spareDate?: boolean; pageDock?: boolean; prepareBar?: (bar: HTMLElement, short?: boolean) => number },
  deps: DependencyList = [],
): BarFit {
  const [fit, setFit] = useState<BarFit>("fits");
  const shown = useRef<BarFit>("fits");
  const held = useRef<string | null>(null);

  // The new state is on the page: if it moved the focused button or link, focus goes with it.
  useIsoLayoutEffect(() => {
    shown.current = fit;
    const key = held.current;
    held.current = null;
    if (!key || (document.activeElement && document.activeElement !== document.body)) return;
    for (const el of layout.current?.querySelectorAll<HTMLElement>(`[data-fit-key="${key}"]`) ?? [])
      if (el.getClientRects().length) return el.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable
  }, [fit]);

  useIsoLayoutEffect(() => {
    const root = layout.current;
    const box = scroller.current;
    const text = words.current;
    if (!root || !box || !text) return setFit("fits");
    const html = document.documentElement;

    const measure = () => {
      const focused = root.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
      const pageY = window.scrollY;
      const boxY = box.scrollTop;
      const hides = () =>
        end?.current
          ? end.current.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom + 1
          : box.scrollHeight - box.clientHeight > 1;
      let next: BarFit = "fits";
      root.dataset.barFit = next;
      if (strip) root.dataset.strip = root.dataset.stripLines ?? "2";
      if (spareDate) delete root.dataset.dateLine;
      // Settle STOP action widths before counting the lines above the bar.
      const grew = (bar?.current && prepareBar?.(bar.current)) || 0;
      box.scrollTop = 0;
      if (hides()) {
        root.dataset.barFit = next = "pinned";
        const scale = parseFloat(getComputedStyle(html).getPropertyValue("--text-scale")) || 1;
        const pill = Math.max(44, Math.min(16 * scale, 20) * 1.2 + PILL_PAD_PX) + PILL_GAP_PX;
        const tooFew = (extra = 0) => {
          const area = box.getBoundingClientRect();
          return linesBetween(text, area.top, area.bottom - pill + extra) < MIN_LINES;
        };
        // Over a button or link the edge cuts, the pill sits higher (issue 461): count the lines above that.
        const stripTooFew = () => {
          const area = box.getBoundingClientRect();
          const cut = [...text.querySelectorAll<HTMLElement>("button, a")]
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.height > 0 && r.top < area.bottom && r.bottom > area.bottom + 1)
            .map((r) => r.top);
          return linesBetween(text, area.top, Math.min(area.bottom, ...cut) - pill) < MIN_LINES;
        };
        if (strip)
          for (const less of ["1", "flow"]) {
            if (root.dataset.strip === less) continue;
            if (!hides() || !stripTooFew()) break;
            root.dataset.strip = less;
          }
        // The strip gave its room and the words fit after all.
        if (strip && !hides()) root.dataset.barFit = next = "fits";
        // The date line above STOP gives its room first (designer, PR 489).
        if (spareDate && tooFew()) {
          root.dataset.dateLine = "off";
          if (!hides()) root.dataset.barFit = next = "fits";
        }
        // Labels on two or more lines made the bar taller: it gives back what it can, and it never
        // leaves the screen for that growth alone (issue 488).
        if (grew && next === "pinned" && bar?.current && tooFew()) prepareBar?.(bar.current, true);
        if (grew && !hides()) root.dataset.barFit = next = "fits";
        const canUnpin = !bar || !!bar.current;
        if (next === "pinned" && canUnpin && tooFew(grew)) {
          if (lead?.current) {
            root.dataset.barFit = next = "split";
            const roomier = box.getBoundingClientRect();
            if (linesBetween(lead.current, roomier.top, roomier.bottom - pill) < MIN_LINES) next = "unpinned";
          } else next = "unpinned";
          root.dataset.barFit = next;
        }
      }
      if (pageDock && shortLargePage()) root.dataset.barFit = next = "unpinned";
      // For a page whose words are narrower than the screen: where the pill and its fade go.
      const at = text.getBoundingClientRect();
      const edge = root.getBoundingClientRect().left;
      root.style.setProperty("--words-left", `${at.left}px`);
      // The same, from the layout's own edge: French and Spanish pages have sides on small phones.
      root.style.setProperty("--words-inset", `${at.left - edge}px`);
      root.style.setProperty("--words-width", `${at.width}px`);
      if (strip) {
        // The live words are as wide as the cards' column, which a short card doesn't fill on a wide screen.
        const column = (text.closest("[data-advice]") ?? text).getBoundingClientRect();
        root.style.setProperty("--strip-inset", `${column.left - edge}px`);
        root.style.setProperty("--strip-width", `${column.width}px`);
      }
      // Measuring must not move what the person is reading.
      box.scrollTop = boxY;
      if (window.scrollY !== pageY) window.scrollTo({ top: pageY, behavior: "instant" });
      if (focused) {
        if (next !== shown.current) held.current = focused.dataset.fitKey ?? null;
        // A button hidden for a moment while measuring loses focus.
        if (document.activeElement !== focused && focused.getClientRects().length) focused.focus({ preventScroll: true });
        // Hidden in the new state: let go, so the effect above can pass focus on.
        else if (!focused.getClientRects().length) focused.blur();
      }
      setFit(next);
    };

    let width = html.clientWidth;
    let height = window.innerHeight;
    const onResize = () => {
      const small = html.clientWidth === width && Math.abs(window.innerHeight - height) < BROWSER_BAR_PX;
      if (small && root.dataset.barFit === "unpinned" && !pageDock) return;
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
    settings.observe(html, { attributes: true, attributeFilter: ["data-text-step", "data-contrast", "lang", "data-privacy-panel"] });
    // How many lines the live words may have is settled elsewhere (lib/listening/use-warning-room.ts).
    if (strip) settings.observe(root, { attributes: true, attributeFilter: ["data-strip-lines"] });
    window.addEventListener("resize", onResize);
    if (prepareBar) document.fonts.addEventListener("loadingdone", measure);
    return () => {
      delete root.dataset.barFit;
      delete root.dataset.strip;
      delete root.dataset.dateLine;
      observer.disconnect();
      settings.disconnect();
      window.removeEventListener("resize", onResize);
      if (prepareBar) document.fonts.removeEventListener("loadingdone", measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refs are stable; the caller names what changes the bar
  }, deps);

  return fit;
}
