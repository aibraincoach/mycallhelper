"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";

/** Issue 501: measure the label so the shared pill rule follows actual wrapping. */
export function WrappingPill({ label, className, testId, ...buttonProps }: { label: string; className: string; testId?: string } & Omit<ComponentPropsWithoutRef<"button">, "children" | "type">) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const button = buttonRef.current;
    const text = labelRef.current;
    if (!button || !text) return;
    const measure = () => {
      const range = document.createRange();
      range.selectNodeContents(text);
      const lines = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
      button.dataset.lines = lines.size > 1 ? "2" : "1";
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(button);
    sizes.observe(text);
    const settings = new MutationObserver(measure);
    settings.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step"] });
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      sizes.disconnect();
      settings.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [label]);
  return (
    <button type="button" ref={buttonRef} className={`wrapping-pill ${className}`} data-testid={testId} {...buttonProps}>
      <span ref={labelRef}>{label}</span>
    </button>
  );
}
