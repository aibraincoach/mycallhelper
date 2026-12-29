"use client";

import { useLayoutEffect, useRef } from "react";

export function shortLargePage(): boolean {
  return window.innerHeight < 600 && Number(document.documentElement.dataset.textStep ?? 0) >= 3;
}

/** Measure a phone's fixed actions so the last page words can scroll above them. */
export function usePinnedDock(visible = true, layoutKey = false) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!visible || !ref.current) return;
    const dock = ref.current;
    const root = document.documentElement;
    const update = () => {
      const height = getComputedStyle(dock).position === "fixed" ? dock.getBoundingClientRect().height : 0;
      root.style.setProperty("--v5-page-dock", `${height}px`);
      root.style.scrollPaddingBottom = `${height}px`;
    };
    const observer = new ResizeObserver(update);
    observer.observe(dock);
    window.addEventListener("resize", update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      root.style.removeProperty("--v5-page-dock");
      root.style.removeProperty("scroll-padding-bottom");
    };
  }, [visible, layoutKey]);
  return ref;
}
