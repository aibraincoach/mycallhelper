"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/lib/i18n/react";
import { privacyNoticeShowing } from "@/lib/privacy/visit";
import { cueCoversControl } from "@/lib/v5-cue-controls";
import styles from "./more-below.module.css";

type MoreBelowProps = { label?: string; target: RefObject<HTMLElement | null>; scroller?: RefObject<HTMLElement | null>; dock?: number; dockRef?: RefObject<HTMLElement | null>; clipContent?: RefObject<HTMLElement | null>; keepOnProgrammaticScroll?: boolean; includeFooter?: boolean };

export function MoreBelow({ target, scroller, dock = 0, dockRef, clipContent, label, keepOnProgrammaticScroll = false, includeFooter = false }: MoreBelowProps) {
  const t = useT();
  const words = label ?? t.pageScroll.moreBelow;
  const button = useRef<HTMLButtonElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const dismissed = useRef(false);
  const [mode, setMode] = useState<"pill" | "row" | null>(null);
  const [position, setPosition] = useState<CSSProperties>({});
  const [pageRow, setPageRow] = useState(false);
  useLayoutEffect(() => {
    const end = target.current;
    const area = scroller?.current;
    if (!end) return;
    const oldPadding = end.style.marginBottom;
    const content = clipContent?.current;
    const oldClip = content?.style.clipPath ?? "";
    const clipAt = (edge: number | null) => {
      if (!content) return;
      const clip = edge === null ? oldClip : `inset(0 0 ${Math.max(0, content.getBoundingClientRect().bottom - edge)}px 0)`;
      if (content.style.clipPath !== clip) content.style.clipPath = clip;
    };
    const scope = area ?? end.closest("[data-v5-screen]") ?? document.body;
    let before = area?.scrollTop ?? window.scrollY;
    // A new card or accordion answer can remount the cue while the reader
    // is already down the page. Never clip a scrolled page to its first view.
    if (before > 1 && !keepOnProgrammaticScroll) { dismissed.current = true; setMode(null); }
    let userAt = -Infinity;
    const markUser = () => { userAt = performance.now(); };
    const update = () => {
      if (privacyNoticeShowing() && !end.closest("[data-privacy-notice]")) {
        setMode(null); clipAt(null); end.style.marginBottom = oldPadding;
        return;
      }
      if (dismissed.current) return;
      const bounds = area?.getBoundingClientRect();
      const rowHeight = area && frame.current?.dataset.mode === "row" ? frame.current.offsetHeight : 0;
      const dockElement = dockRef?.current;
      const fixedDock = dockElement && getComputedStyle(dockElement).position === "fixed";
      const dockEdge = fixedDock ? dockElement.getBoundingClientRect().top : window.innerHeight - dock;
      const noDock = !fixedDock && !area && dock === 0;
      const edge = (bounds?.bottom ?? dockEdge) + rowHeight;
      const footer = includeFooter ? document.querySelector('[data-testid="privacy-footer"]') : null;
      const below = Math.max(end.getBoundingClientRect().bottom, footer?.getBoundingClientRect().bottom ?? 0) > edge + 1;
      if (!below) {
        setMode(null);
        clipAt(null);
        end.style.marginBottom = oldPadding;
        return;
      }
      const height = Math.max(48, button.current?.offsetHeight ?? 48);
      const stripTop = edge - 8 - Math.max(height, 56);
      const protectedContent = [...scope.querySelectorAll("h1,h2,h3,[data-more-below-heading],[data-v5-card=stop],[data-v5-card=careful],[data-v5-warning-note]")];
      const headingBlocked = protectedContent.some(node => {
        const rect = node.getBoundingClientRect();
        return getComputedStyle(node).visibility !== "hidden" && rect.bottom > stripTop && rect.top < edge && rect.width > 0 && rect.height > 0;
      });
      const blocked = headingBlocked || cueCoversControl(scope, stripTop, edge, fixedDock ? dockElement : null);
      setMode(blocked ? "row" : "pill");
      setPageRow(noDock && blocked);
      // A pinned form's field section is a separate scroll content area, so
      // the row can give it a real visible edge without clipping the dock.
      clipAt(blocked && fixedDock ? edge - 48 : null);
      const parent = area?.parentElement?.getBoundingClientRect();
      setPosition({ bottom: (parent?.bottom ?? window.innerHeight) - edge,
        left: (bounds?.left ?? 0) - (parent?.left ?? 0), width: bounds?.width ?? window.innerWidth });
      const margin = `${(blocked ? 48 : height) + 16}px`;
      if (end.style.marginBottom !== margin) end.style.marginBottom = margin;
    };
    const scroll = () => {
      const current = area?.scrollTop ?? window.scrollY;
      if (Math.abs(current - before) < 1) return;
      before = current;
      if (keepOnProgrammaticScroll && performance.now()-userAt > 1000) { update(); return; }
      dismissed.current = true;
      end.style.marginBottom = oldPadding;
      clipAt(null);
      setMode(null);
    };
    const resize = new ResizeObserver(update);
    resize.observe(scope);
    if (area && area !== scope) resize.observe(area);
    resize.observe(end);
    if (button.current) resize.observe(button.current);
    if (dockRef?.current) resize.observe(dockRef.current);
    for (const child of scope.children) resize.observe(child);
    const textSize = new MutationObserver(update);
    textSize.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step", "data-privacy-panel"] });
    const inputEvents = ["wheel","touchmove","keydown","pointerdown"] as const;
    for (const event of inputEvents) window.addEventListener(event,markUser,{passive:true});
    (area ?? window).addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      for (const event of inputEvents) window.removeEventListener(event,markUser);
      resize.disconnect();
      textSize.disconnect();
      (area ?? window).removeEventListener("scroll", scroll);
      window.removeEventListener("resize", update);
      end.style.marginBottom = oldPadding;
      clipAt(null);
    };
  }, [target, scroller, dock, dockRef, clipContent, keepOnProgrammaticScroll, includeFooter]);

  const cue = <div ref={frame} className={styles.v5Cue} data-testid="more-below" data-shown={!!mode} data-mode={mode ?? undefined} data-no-dock-row={mode === "row" && pageRow ? "true" : undefined} data-in-box={scroller ? "true" : undefined} style={mode === "row" && scroller ? undefined : position} aria-hidden="true">
    <button ref={button} type="button" tabIndex={-1} data-call-action="more-below" onMouseDown={e => e.preventDefault()} onClick={() => {
      dismissed.current = true;
      if (target.current) target.current.style.removeProperty("margin-bottom");
      setMode(null);
      const area = scroller?.current;
      const dockElement = dockRef?.current;
      const edge = dockElement && getComputedStyle(dockElement).position === "fixed"
        ? dockElement.getBoundingClientRect().top : window.innerHeight - dock;
      if (pageRow && dockElement) {
        // If the row is cutting off an in-flow action, reveal that action
        // whole. A page-sized scroll could otherwise skip the very button.
        const action = [...dockElement.querySelectorAll<HTMLElement>("[data-v5-button]")].find(el => {
          const rect = el.getBoundingClientRect();
          return rect.top < edge && rect.bottom > edge - 48;
        });
        if (action) { action.scrollIntoView({ block: "center", behavior: "instant" }); return; }
      }
      (area ?? window).scrollBy(0, Math.max(64, (area?.clientHeight ?? edge) - 120));
    }}>{words} ↓</button>
  </div>;
  // The fixed no-bar row forms the lower edge of the visible page. It
  // lives outside the clipped page so no content can be tapped underneath.
  return mode === "row" && pageRow ? createPortal(cue, document.body) : cue;
}
