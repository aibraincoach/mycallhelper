"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * A button's label beside an icon. Once it wraps, CSS gives its box the full width that is left, so the
 * icon ends up far from the words. This sets the box to its longest line (designer, issue 475); on one
 * line nothing is set. The words, their size and where they break stay as they were.
 */
export function HugLabel({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const button = el?.parentElement;
    if (!el || !button) return;
    const measure = () => {
      el.style.width = "";
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = [...range.getClientRects()].filter((r) => r.width > 1);
      if (new Set(lines.map((r) => Math.round(r.top))).size > 1) el.style.width = `${Math.ceil(Math.max(...lines.map((r) => r.width))) + 1}px`;
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(button);
    // A text step can change the words' size and leave the button's own size alone.
    const settings = new MutationObserver(measure);
    settings.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step", "data-contrast"] });
    document.fonts?.addEventListener("loadingdone", measure);
    return () => {
      sizes.disconnect();
      settings.disconnect();
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [children]);

  return (
    <span ref={ref} className={className} style={{ minWidth: 0 }}>
      {children}
    </span>
  );
}
