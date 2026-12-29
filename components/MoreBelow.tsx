"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useT } from "@/lib/i18n/react";
import { privacyNoticeShowing } from "@/lib/privacy/visit";
import { cueCoversControl } from "@/lib/v5-cue-controls";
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
 * Buttons, links, text boxes and selects are never dimmed or covered: see `placeClear`. `over`: except on
 * My calls, where the pill may lie over a row (designer, PR 456).
 * `dock`: the height of a bar fixed to the bottom of the screen, which the pill sits on.
 * `panel`: a box on the page, as [its outside, the part inside its border]. There the fade lies inside
 * the border, in the box's own background; the border keeps its full strength.
 */
type MoreBelowProps = { label?: string; target: RefObject<HTMLElement | null>; scroller?: RefObject<HTMLElement | null>; dock?: number; dockRef?: RefObject<HTMLElement | null>; clipContent?: RefObject<HTMLElement | null>; over?: boolean; v5?: boolean; panel?: [RefObject<HTMLElement | null>, RefObject<HTMLElement | null>] };

export function MoreBelow(props: MoreBelowProps) {
  return props.v5 ? <V5MoreBelow {...props} /> : <LegacyMoreBelow {...props} />;
}

function V5MoreBelow({ target, scroller, dock = 0, dockRef, clipContent, label }: MoreBelowProps) {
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
    if (before > 1) { dismissed.current = true; setMode(null); }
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
      const below = end.getBoundingClientRect().bottom > edge + 1;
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
      dismissed.current = true;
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
    (area ?? window).addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      resize.disconnect();
      textSize.disconnect();
      (area ?? window).removeEventListener("scroll", scroll);
      window.removeEventListener("resize", update);
      end.style.marginBottom = oldPadding;
      clipAt(null);
    };
  }, [target, scroller, dock, dockRef, clipContent]);

  const cue = <div ref={frame} className={styles.v5Cue} data-testid="more-below" data-shown={!!mode} data-mode={mode ?? undefined} data-no-dock-row={mode === "row" && pageRow ? "true" : undefined} data-in-box={scroller ? "true" : undefined} style={mode === "row" && scroller ? undefined : position} aria-hidden="true">
    <button ref={button} type="button" tabIndex={-1} data-call-action="more-below" onMouseDown={e => e.preventDefault()} onClick={() => {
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

function LegacyMoreBelow({ target, scroller, dock = 0, panel, over = false, v5 = false }: MoreBelowProps) {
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

  useLayoutEffect(() => {
    const frame = box.current;
    const button = pill.current;
    if ((over && !v5) || !frame || !button) return;
    const area = scroller?.current ?? null;
    const place = () => {
      placeClear(frame, button, area, dock, null, v5 && over);
      markUnder(frame, button);
      if (panel?.[0].current && panel[1].current) fadeInside(frame, panel[0].current, panel[1].current);
    };
    place();
    // Text size, language and window changes all change one of these sizes.
    const sizes = new ResizeObserver(place);
    sizes.observe(document.body);
    for (const el of [area, ...(area?.children ?? [])]) if (el) sizes.observe(el);
    document.addEventListener("scroll", place, { capture: true, passive: true });
    window.addEventListener("resize", place);
    return () => {
      sizes.disconnect();
      document.removeEventListener("scroll", place, { capture: true });
      window.removeEventListener("resize", place);
    };
  }, [scroller, panel, shown, dock, over, v5]);

  if (shown === null) return null;

  const scrollOn = () => {
    // One screen of readable words: from under the top bar to the pill, less one line.
    const box = scroller?.current;
    const top = box ? box.getBoundingClientRect().top : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const end = pill.current?.getBoundingClientRect().top ?? window.innerHeight;
    (box ?? window).scrollBy(0, Math.max(OVERLAP_PX, end - top - OVERLAP_PX));
  };

  return (
    <div ref={box} className={styles.moreBelow} data-shown={shown} data-v5-more={v5 || undefined} data-in-box={scroller ? "true" : undefined} style={dock ? ({ "--dock": `${dock}px` } as CSSProperties) : undefined} data-testid="more-below" aria-hidden="true">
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

/** What a person sees of a control: a plain text link is its words, not the empty touch area around them. */
function shapeOf(el: HTMLElement): DOMRect {
  const css = getComputedStyle(el);
  const plain = el.tagName !== "INPUT" && parseFloat(css.borderTopWidth) === 0 && /^rgba.*, 0\)$/.test(css.backgroundColor);
  if (!plain || !el.textContent?.trim()) return el.getBoundingClientRect();
  const words = document.createRange();
  words.selectNodeContents(el);
  return words.getBoundingClientRect();
}

/**
 * Designer, Dec 26 (PR 450, for every screen): where a button, link or text box is cut by the edge, or
 * lies where the pill and fade would be, both stop at its top, the pill 12px above it. With no room
 * for the pill between that one and the one before, the pill waits: the cut one is the sign.
 * Where the whole page scrolls, the pill is part of the page while it is there, so it moves with the
 * button instead of chasing it. Words marked `data-pill-keep` (STOP's own, designer, issue 461) are
 * kept clear there like the one before; so is every word in `words`. In a scrolling box (`area`) it moves up from the box's bottom edge.
 */
function placeClear(frame: HTMLElement, pill: HTMLElement, area: HTMLElement | null, dock = 0, words: HTMLElement | null = null, allowRows = false) {
  const height = pill.offsetHeight;
  const was = pill.getBoundingClientRect().top;
  const safe = area ? 0 : parseFloat(getComputedStyle(frame).getPropertyValue("--safe")) || 0;
  const edge = area ? (frame.parentElement?.getBoundingClientRect().bottom ?? 0) : window.innerHeight - dock;
  const top = area ? area.getBoundingClientRect().top : parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
  const all = [...(area ?? document).querySelectorAll<HTMLElement>("button, a[href], input, select")]
    .filter((el) => !frame.contains(el) && !el.closest('[data-testid="top-bar"]') && !(allowRows && el.closest("[data-v5-list-row]")) && getComputedStyle(el).visibility === "visible")
    .map(el => allowRows && el.dataset.testid === "delete-all-calls" ? el.getBoundingClientRect() : shapeOf(el))
    .filter((r) => r.width > 2)
    .sort((x, y) => x.top - y.top);
  const at = all.findLastIndex((r) => r.top < edge && r.bottom > edge - safe - GAP_PX - height - FADE_PX);
  let next = "rest";
  let lift = at >= 0 ? all[at].top : 0;
  if (at >= 0) {
    const kept = [...(area ?? document).querySelectorAll("[data-pill-keep]")].map((el) => el.getBoundingClientRect().bottom).concat(words ? lineEnds(words) : []).filter((y) => y <= all[at].top + 1);
    const room = all[at].top - Math.max(top, all[at - 1]?.bottom ?? 0, ...kept);
    next = room < Math.max(MIN_ROOM_PX, height + GAP_PX) ? "wait" : "above";
    // The fade is taller than the pill: it stops short of the one before, too.
    frame.style.setProperty("--room", `${room}px`);
  }
  // Only a restored warning whose card is wholly in view: then the connect card under it is the
  // thing hidden. When the warning's own words are cut (large text), placeClear behaves as on main:
  // the pill shows over the card with its fade. Live calls (no connect area) never enter.
  const connectArea = area?.querySelector('[data-testid="listen-connect-area"]');
  const warningCard = area?.querySelector<HTMLElement>(".v4-stop, .v4-careful");
  const boxRect = area?.getBoundingClientRect();
  const cardRect = warningCard?.getBoundingClientRect();
  const restoredWhole =
    !!connectArea && !!boxRect && !!cardRect && cardRect.top >= boxRect.top - 1 && cardRect.bottom <= boxRect.bottom + 1;
  // A restored warning: if the pill at rest, its own padding up from the box bottom, covers
  // no control and no kept word, it stays. If that rest covers the connect card, it sits above
  // those words when there is room, the same way it sits above a cut button.
  if (area && restoredWhole) {
    const padNow = parseFloat(getComputedStyle(frame).paddingBottom);
    const pad = Number.isFinite(padNow) ? padNow : GAP_PX;
    const restBottom = edge - pad;
    const restTop = restBottom - height;
    const pillBox = pill.getBoundingClientRect();
    const hits = (r: DOMRect) => r.width > 2 && r.bottom > restTop + 1 && r.top < restBottom - 1 && r.right > pillBox.left + 1 && r.left < pillBox.right - 1;
    const wordRoots = [...area.querySelectorAll<HTMLElement>("[data-pill-keep], .v4-careful, [data-testid='listen-connecting'], [data-testid='listen-connect-failed'], [data-testid='stop-email-status']")];
    const covered = wordRoots.flatMap(lineRects).concat(words ? lineRects(words) : []).filter(hits);
    if (!covered.length && !all.some(hits)) next = "rest";
    else if (next === "rest" && covered.length) {
      const lineTop = Math.min(...covered.map((r) => r.top));
      const before = wordRoots.flatMap(lineEnds).filter((y) => y <= lineTop + 1);
      const room = lineTop - Math.max(top, ...before);
      if (room >= Math.max(MIN_ROOM_PX, height + GAP_PX)) {
        const liftBottom = lineTop - GAP_PX;
        const liftTop = liftBottom - height;
        const liftHits = (r: DOMRect) => r.width > 2 && r.bottom > liftTop + 1 && r.top < liftBottom - 1 && r.right > pillBox.left + 1 && r.left < pillBox.right - 1;
        const liftCovers = wordRoots.flatMap(lineRects).concat(words ? lineRects(words) : []).some(liftHits) || all.some(liftHits);
        if (!liftCovers) {
          next = "above";
          lift = lineTop;
          frame.style.setProperty("--room", `${room}px`);
        } else next = "wait";
      } else next = "wait";
    }
  }
  const moved = frame.dataset.place !== next;
  frame.dataset.place = next;
  if (next === "above" && area) {
    frame.style.bottom = `${edge - lift}px`;
  } else if (next === "above") {
    frame.style.top ||= "0px";
    const off = all[at].top - frame.getBoundingClientRect().bottom;
    if (Math.abs(off) > 0.5) frame.style.top = `${parseFloat(frame.style.top) + off}px`;
  } else {
    frame.style.top = "";
    frame.style.bottom = "";
  }
  // Notes below only, and only under 500px tall: if the pill would still lie on a
  // Be careful word, it waits. More below is left as it was. The wait is the same
  // data-place the pill already uses.
  if (words && window.innerHeight < 500 && next !== "wait") {
    const careful = document.querySelector<HTMLElement>(".listening .v4-careful");
    if (careful && carefulWordHits(careful, pill.getBoundingClientRect())) {
      next = "wait";
      frame.dataset.place = "wait";
      frame.style.top = "";
      frame.style.bottom = "";
    }
  }
  // From one side of a button to the other it fades in, rather than sliding over the button.
  if (moved && Math.abs(pill.getBoundingClientRect().top - was) > FADE_PX) frame.animate?.([{ opacity: 0 }, { opacity: 1 }], 160);
}

/** Tight card padding, and no less. The normal padding stays the stylesheet value. */
const TIGHT_PAD_PX = 16;

/**
 * Card padding for the page at rest at the top. Scroll is added back so the
 * answer does not change while the person scrolls. Inline padding is set only
 * for the tight case; every other case keeps the stylesheet padding.
 */
function fitCarefulPad(area: HTMLElement, pill: HTMLElement | null, floor: number, pageScroll: boolean) {
  const card = area.querySelector<HTMLElement>(".v4-careful");
  if (!card) return;
  card.style.paddingTop = "";
  card.style.paddingBottom = "";
  if (window.innerHeight >= 500) return;
  const scrolled = pageScroll ? window.scrollY : area.scrollTop;
  const normal = parseFloat(getComputedStyle(card).paddingTop);
  const cardBottomRest = card.getBoundingClientRect().bottom + scrolled;
  // Words cut at the stylesheet padding: More below stays as on main.
  if (!Number.isFinite(normal) || cardBottomRest > floor + 1) return;
  const height = pill?.offsetHeight || 44;
  const frame = area.parentElement?.querySelector<HTMLElement>("[data-testid='more-below']");
  const edge = frame?.parentElement?.getBoundingClientRect().bottom ?? floor;
  const restTop = edge - GAP_PX - height;
  const pillBox = pill?.getBoundingClientRect();
  const under = carefulWordBottoms(card).some((word) => {
    const bottomRest = word.bottom + scrolled;
    if (bottomRest <= restTop) return false;
    if (!pillBox || pillBox.width < 2) return true;
    return word.right > pillBox.left + 1 && word.left < pillBox.right - 1;
  });
  if (under && normal > TIGHT_PAD_PX) {
    card.style.paddingTop = `${TIGHT_PAD_PX}px`;
    card.style.paddingBottom = `${TIGHT_PAD_PX}px`;
  }
}

function carefulWordBottoms(card: HTMLElement): DOMRect[] {
  const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const rects: DOMRect[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.textContent ?? "";
    const re = /\S+/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(value))) {
      range.setStart(node, match.index);
      range.setEnd(node, match.index + match[0].length);
      for (const box of range.getClientRects()) if (box.width >= 1 && box.height >= 1) rects.push(box);
    }
  }
  return rects;
}

function carefulWordHits(card: HTMLElement, pill: DOMRect): boolean {
  if (pill.width < 2 || pill.height < 2) return false;
  return carefulWordBottoms(card).some((word) => {
    const overlapX = Math.min(word.right, pill.right) - Math.max(word.left, pill.left);
    const overlapY = Math.min(word.bottom, pill.bottom) - Math.max(word.top, pill.top);
    return overlapX > 0.5 && overlapY > 0.5;
  });
}

/** Where each line of words in `el` ends. */
function lineEnds(el: HTMLElement): number[] {
  return lineRects(el).map((r) => r.bottom);
}

/** Each line of words in `el`. */
function lineRects(el: HTMLElement): DOMRect[] {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const rects: DOMRect[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (r.width > 2) rects.push(r);
  }
  return rects;
}

/** Whole pill on the warning card: no edge. Any part on the page: the edge. No fade when no words sit behind the pill. */
function markUnder(frame: HTMLElement, pill: HTMLElement) {
  const card = document.querySelector<HTMLElement>(".listening .v4-stop, .listening .v4-careful");
  if (!card) {
    delete frame.dataset.under;
    delete frame.dataset.fade;
    return;
  }
  const box = pill.getBoundingClientRect();
  frame.dataset.under = box.bottom <= card.getBoundingClientRect().bottom + 1 ? "card" : "page";
  const alarm = card.classList.contains("v4-stop") ? document.querySelector<HTMLElement>('[data-testid="false-alarm"]') : null;
  const ends = alarm ? lineEnds(alarm) : lineEnds(card);
  const last = ends.length ? Math.max(...ends) : card.getBoundingClientRect().bottom;
  if (box.top >= last) frame.dataset.fade = "off";
  else delete frame.dataset.fade;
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
 * there is a note and the end of the newest one doesn't show (designer, issue 465). One pill at a time, never over a button. `bar` is given when it follows the card and the whole page scrolls.
 */
export function CardBelow({ scroller, end, bar }: Record<"scroller" | "end", RefObject<HTMLElement | null>> & { bar?: RefObject<HTMLElement | null> }) {
  const words = useT().pageScroll;
  const box = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const [kind, setKind] = useState<"card" | "notes" | null>(null);
  // Fading out, it keeps the words it had.
  const [label, setLabel] = useState<"card" | "notes">("card");
  // The note the last press went to: a note that arrives just after it is followed too (fault 2).
  const pressedRef = useRef<{ note: HTMLElement | null; at: number } | null>(null);

  useLayoutEffect(() => {
    const area = scroller.current;
    if (!area) return;
    let frame = 0;
    let resized = true;
    const measure = () => {
      frame = 0;
      const floorNow = bar ? window.innerHeight : Math.min(area.getBoundingClientRect().bottom, window.innerHeight);
      fitCarefulPad(area, pill.current, floorNow, !!bar);
      if (resized && !bar) flowNotes(area);
      resized = false;
      box.current?.style.setProperty("--pill-h", `${pill.current?.offsetHeight ?? 44}px`);
      const floor = bar ? window.innerHeight : Math.min(area.getBoundingClientRect().bottom, window.innerHeight);
      let last = (bar ?? end).current?.getBoundingClientRect().bottom ?? 0;
      const note = newestNote(area);
      let next: "card" | "notes" | null = last > floor + 1 ? "card" : note && noteHidden(note, floor) ? "notes" : null;
      // A note that arrives during or just after a press is the one the person asked to see:
      // go to it too while the pill still says Notes below, once per press.
      const pressed = pressedRef.current;
      if (next === "notes" && note && pressed && pressed.note !== note && Date.now() - pressed.at < 800) {
        const room = bar ? window.innerHeight : area.clientHeight;
        if (note.offsetHeight <= room) {
          pressed.note = note;
          note.scrollIntoView({ block: "nearest" });
          // The pill must match what is hidden after that move, not before it.
          last = (bar ?? end).current?.getBoundingClientRect().bottom ?? 0;
          next = last > floor + 1 ? "card" : noteHidden(note, floor) ? "notes" : null;
        }
      }
      setKind(next);
      if (next) setLabel(next);
      // The card's words all show then: "Notes below" waits rather than lie on them over a cut button.
      const card = next === "notes" ? area.querySelector<HTMLElement>('[data-testid="advice"]') : null;
      if (box.current && pill.current) placeClear(box.current, pill.current, bar ? null : area, 0, card);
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
    pressedRef.current = { note, at: Date.now() };
    if (kind === "notes" && note) {
      // To the end of the notes' own box: from there it follows new notes again.
      const own = ownScroll(note);
      if (own && own.scrollTop + own.clientHeight < own.scrollHeight - 4) {
        own.scrollTop = own.scrollHeight;
        if (own.getBoundingClientRect().bottom <= (bar ? window.innerHeight : area.getBoundingClientRect().bottom) + 1) return;
      }
      const room = bar ? window.innerHeight : area.clientHeight;
      const start = bar ? parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0 : area.getBoundingClientRect().top;
      const tall = note.offsetHeight > room;
      // A note taller than the view: from its first line, then on to its end.
      if (!tall || note.getBoundingClientRect().top > start + 1) return note.scrollIntoView({ block: tall ? "start" : "nearest" });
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

/**
 * Notes scroll in a box of their own that takes the room the card leaves. Where that is less than
 * the newest note needs, they join the card's scroll instead, where "Notes below" leads to all of it. Decided afresh each time, with the scroll position kept.
 */
function flowNotes(area: HTMLElement) {
  const at = area.scrollTop;
  delete area.dataset.notesFlow;
  const note = newestNote(area);
  const own = note?.closest<HTMLElement>('[data-testid="note-scroll"]');
  if (note && own && own.clientHeight + 1 < note.offsetHeight) area.dataset.notesFlow = "on";
  if (area.scrollTop !== at) area.scrollTop = at;
}

function newestNote(area: HTMLElement): HTMLElement | null {
  const all = area.querySelectorAll<HTMLElement>('[data-testid="note"]');
  return all[all.length - 1] ?? null;
}

/** The notes' own scrolling box, when they scroll there and not with the card. */
function ownScroll(note: HTMLElement): HTMLElement | null {
  const own = note.closest<HTMLElement>('[data-testid="note-scroll"]');
  return own && getComputedStyle(own).overflowY !== "visible" ? own : null;
}

/** The end of the note is past the bottom edge, or below the notes' own box after scrolling back there. */
function noteHidden(note: HTMLElement, floor: number): boolean {
  const own = ownScroll(note)?.getBoundingClientRect().bottom ?? floor;
  return note.getBoundingClientRect().bottom > Math.min(floor, own) + 1 || own > floor + 1;
}
