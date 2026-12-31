import { useLayoutEffect, useRef, type RefObject } from "react";
import styles from "../app/call/call-summary.module.css";

/** Issue 451: the Summary / Everything said tabs stack only when the words
    don't fit one row. The effect runs when the tabs appear (they load from
    IndexedDB after the first paint), measures the one-row state every time
    and writes the flag on the DOM node in the same tick, so nothing flickers.
    A ResizeObserver alone can't go back: stacked buttons are full width, so
    their scrollWidths always exceed the row. Instead the measure forces the
    one-row state (dataset off, tabs nowrap), compares the buttons' natural
    widths plus gap and padding with the parent's inner width, then sets the
    flag. Observed: the parent and the buttons, plus html text-size, contrast
    and language changes, like components/useBarFit.ts. */

export function SavedTabs({
  label,
  summaryLabel,
  everythingLabel,
  active,
  onSelect,
  everythingRef,
}: {
  label: string;
  summaryLabel: string;
  everythingLabel: string;
  active: "summary" | "full";
  onSelect: (tab: "summary" | "full") => void;
  everythingRef: RefObject<HTMLButtonElement | null>;
}): React.JSX.Element {
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const measure = () => {
      // One-row state first: nowrap tabs report their natural widths.
      el.dataset.stacked = "false";
      const cs = getComputedStyle(el);
      const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth);
      const gap = parseFloat(cs.columnGap) || 0;
      const btns = [...el.querySelectorAll("button")];
      const need = btns.reduce((n, b) => n + b.scrollWidth, 0) + gap * Math.max(0, btns.length - 1);
      const parent = el.parentElement as HTMLElement | null;
      if (!parent) return;
      const pCS = getComputedStyle(parent);
      const avail = parent.clientWidth - parseFloat(pCS.paddingLeft) - parseFloat(pCS.paddingRight);
      el.dataset.stacked = need + pad > avail + 0.01 || btns.some(b => b.scrollWidth > b.clientWidth + 1) ? "true" : "false";
    };
    measure();
    const html = document.documentElement;
    const ro = new ResizeObserver(measure);
    if (el.parentElement) ro.observe(el.parentElement);
    el.querySelectorAll("button").forEach((b) => ro.observe(b));
    const settings = new MutationObserver(measure);
    settings.observe(html, { attributes: true, attributeFilter: ["data-text-step", "data-contrast", "lang"] });
    // A web font that arrives after stacking changes no size, so nothing would
    // measure again.
    let dead = false;
    document.fonts?.ready.then(() => {
      if (!dead) measure();
    }).catch(() => {});
    return () => {
      dead = true;
      ro.disconnect();
      settings.disconnect();
    };
  }, []);

  return (
    <div role="group" aria-label={label} className={styles.tabs} ref={listRef}>
      <button
        type="button"
        data-call-action="saved-summary-tab"
        aria-pressed={active === "summary"}
        className={active === "summary" ? `${styles.tab} ${styles.tabActive}` : styles.tab}
        onClick={() => onSelect("summary")}
      >
        {summaryLabel}
      </button>
      <button
        type="button"
        data-call-action="saved-words-tab"
        aria-pressed={active === "full"}
        ref={everythingRef}
        className={active === "full" ? `${styles.tab} ${styles.tabActive}` : styles.tab}
        onClick={() => onSelect("full")}
      >
        {everythingLabel}
      </button>
    </div>
  );
}
