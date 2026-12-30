"use client";

import { useLayoutEffect } from "react";
import { desiredPressRect, placePressRegions, unionPressRects, pressRectsOverlap, type PressRect, type PressRegion } from "@/lib/v5-press-regions";

type Control = { element: HTMLElement; selector: string; origin: PressRect; position: string; marginTop: number; marginBottom: number };

const controlsSelector = "a[href], button, input, select, textarea, [role=menuitem], [role=checkbox], label:has(input[type=checkbox])";
const scopeSelector = "[data-v5-screen], [data-v5-header], [data-testid='listening-help-sheet']";
const protectedSelector = "[data-v5-button], [role=menuitem], [role=tab], [role=switch], [data-testid='top-bar-brand'], [data-testid='helper-line'], [data-testid='more-below'], [data-v5-list-row], [data-v5-list-row] a, [data-testid='call-row']";

function asRect(rect: DOMRect | DOMRectReadOnly): PressRect {
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
}
let nextPressId = 0;
const identities = new WeakMap<HTMLElement, string>();
function identityFor(element: HTMLElement): string {
  let id = identities.get(element);
  if (!id) { id = String(++nextPressId); identities.set(element, id); }
  return id;
}
function selectorFor(element: HTMLElement): string {
  const id = identityFor(element);
  element.dataset.v5PressId = id;
  return `[data-v5-press-id="${id}"]`;
}
function visibleWords(element: HTMLElement): PressRect[] {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const lines: PressRect[] = [];
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const parent = text.parentElement;
    if (!parent || !text.textContent?.trim() || getComputedStyle(parent).visibility !== "visible" || parent.closest(".visually-hidden")) continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    for (const rect of range.getClientRects()) {
      if (rect.width <= 1 || rect.height <= 1) continue;
      const sameLine = lines.findIndex(line => Math.abs((line.top + line.bottom) / 2 - (rect.top + rect.bottom) / 2) < Math.min(rect.height, line.bottom - line.top) / 2);
      if (sameLine === -1) lines.push(asRect(rect));
      else lines[sameLine] = unionPressRects(lines[sameLine], asRect(rect));
    }
  }
  return lines;
}
function activeScope(): Element | null {
  const dialogs = [...document.querySelectorAll("dialog[open], [role=dialog][aria-modal=true]")];
  return dialogs.reverse().find(dialog => dialog.getClientRects().length > 0 && getComputedStyle(dialog).visibility === "visible") ?? null;
}
function collectControls(): { controls: Control[]; regions: PressRegion[] } {
  const modal = activeScope();
  const elements = modal ? [...modal.querySelectorAll<HTMLElement>(controlsSelector)] : [...document.querySelectorAll<HTMLElement>(controlsSelector)].filter(el => el.closest(scopeSelector));
  const controls: Control[] = [];
  const regions: PressRegion[] = [];
  for (const element of elements) {
    if (element.matches("input[type=checkbox]") && element.closest("label")) continue;
    const style = getComputedStyle(element);
    const rects = [...element.getClientRects()].filter(rect => rect.width > 1 && rect.height > 1);
    if (!rects.length || style.visibility !== "visible" || (element.closest("[inert]") || (element.closest("[aria-hidden=true]") && !element.closest("[data-testid='more-below']")))) continue;
    const box = element.getBoundingClientRect();
    const inline = style.display === "inline";
    const origin = asRect(inline ? rects[0] : box);
    const owner = controls.length;
    controls.push({ element, selector: "", origin, position: style.position, marginTop: parseFloat(style.marginTop) || 0, marginBottom: parseFloat(style.marginBottom) || 0 });
    const protectedTarget = element.matches(protectedSelector) || !!element.closest("[data-testid='more-below']") || element.matches("input, select, textarea, label");
    const staticLink = element.matches(".v5-call-link:not([data-testid=false-alarm])");
    const expandable = !protectedTarget && !staticLink && element.matches("a[href], button");
    const words = expandable ? visibleWords(element) : [];
    const falseAlarm = element.matches('[data-testid="false-alarm"]');
    const fixedCallControl = !!element.closest(".v5-listening > .v5-call-actions, .v5-listening > .v5-more-wrap, .v5-status-column > .v5-more-wrap");
    const button = element.matches("[data-v5-button], input, select, textarea, label") || (element.tagName === "BUTTON" && !expandable && !staticLink);
    if (!words.length) {
      const base = asRect(box);
      if (staticLink) { base.left -= 8; base.right += 8; const extra = Math.max(0, (48 - box.height) / 2); base.top -= extra; base.bottom += extra; }
      regions.push({ owner, base, desired: base, expandable: false, inline, button, falseAlarm, fixedCallControl });
    } else if (inline) {
      for (const baseRect of rects) {
        const base = asRect(baseRect);
        const text = words.filter(word => pressRectsOverlap(word, base));
        const line = text.reduce(unionPressRects, base);
        regions.push({ owner, base, desired: desiredPressRect(base, line), expandable, inline, button, falseAlarm, fixedCallControl });
      }
    } else {
      const base = asRect(box);
      const text = words.reduce(unionPressRects);
      const desired = desiredPressRect(base, text);
      const grows = desired.left < base.left - 0.1 || desired.right > base.right + 0.1 || desired.top < base.top - 0.1 || desired.bottom > base.bottom + 0.1;
      regions.push({ owner, base, desired, expandable: grows || falseAlarm, inline, button, falseAlarm, fixedCallControl });
    }
  }
  return { controls, regions };
}
function number(value: number) { return Number(value.toFixed(2)); }

/** Invisible extensions use the original control's native click and keyboard path. */
export function PressAreas() {
  useLayoutEffect(() => {
    const style = document.createElement("style");
    style.id = "v5-link-press-areas";
    document.head.append(style);
    const sheet = style.sheet;
    if (!sheet) return () => style.remove();
    let frame = 0;
    let lastGeometry = "";
    const observed = new Set<Element>();
    const schedule = () => { if (!frame) frame = requestAnimationFrame(refresh); };
    const resize = new ResizeObserver(schedule);
    function clear() { while (sheet!.cssRules.length) sheet!.deleteRule(0); }
    function put(rule: string) { sheet!.insertRule(rule, sheet!.cssRules.length); }
    function refresh() {
      frame = 0;
      if (!document.querySelector('[data-testid="top-bar"][data-hydrated="true"]')) return;
      const geometry = [...document.querySelectorAll<HTMLElement>(controlsSelector)].filter(el => el.closest(scopeSelector) || el.closest('dialog[open], [role=dialog][aria-modal=true]')).map(el => {
        const r = el.getBoundingClientRect();
        return [identityFor(el), r.x, r.y, r.width, r.height, el.getClientRects().length].join(":");
      }).join("|");
      if (geometry === lastGeometry) return;
      lastGeometry = geometry;
      clear();
      const additions = new Map<HTMLElement, { top: number; bottom: number; baseTop: number; baseBottom: number }>();
      let { controls, regions } = collectControls();
      let placed = placePressRegions(regions);
      // Layout space is a last resort. Re-read the natural target geometry
      // after each 8px adjustment and never add line spacing to inline links.
      for (let pass = 0; pass < 4; pass++) {
        let changed = false;
        for (const region of placed) {
          if (region.inline || (!region.spaceBefore && !region.spaceAfter)) continue;
          const control = controls[region.owner];
          const current = additions.get(control.element) ?? { top: 0, bottom: 0, baseTop: control.marginTop, baseBottom: control.marginBottom };
          current.top += region.spaceBefore;
          current.bottom += region.spaceAfter;
          additions.set(control.element, current);
          changed = true;
        }
        if (!changed) break;
        clear();
        for (const [element, extra] of additions) put(`${selectorFor(element)}{margin-top:${extra.baseTop + extra.top}px!important;margin-bottom:${extra.baseBottom + extra.bottom}px!important}`);
        ({ controls, regions } = collectControls());
        placed = placePressRegions(regions);
      }
      for (const [owner, control] of controls.entries()) {
        const targets = placed.filter(region => region.owner === owner);
        let extra = targets.filter(region => region.expandable);
        if (!extra.length) continue;
        const { element, origin, position } = control;
        const selector = selectorFor(element);
        if (element.matches('[data-testid="false-alarm"]')) {
          const bounds = extra.map(region => region.area).reduce(unionPressRects);
          const fixed = [...document.querySelectorAll<HTMLElement>('.v5-listening > .v5-call-actions [data-v5-button], .v5-listening > .v5-more-wrap button, .v5-status-column > .v5-more-wrap button')]
            .map(button => button.getBoundingClientRect())
            .filter(rect => rect.right > bounds.left && rect.left < bounds.right && rect.bottom > bounds.top - 24);
          const limit = Math.min(Infinity, ...fixed.map(rect => rect.top - 24));
          if (bounds.bottom > limit) {
            // Preserve the visible text and underline. The native invisible
            // extension is the only pointer target while crossing this gap.
            put(`${selector}{pointer-events:none!important}`);
            extra = extra.map(region => ({ ...region, area: { ...region.area, bottom: Math.min(region.area.bottom, limit) } })).filter(region => region.area.bottom > region.area.top);
            if (!extra.length) continue;
          }
        }
        const area = extra.map(region => region.area).reduce(unionPressRects);
        const paths = extra.map(({ area: box }) => {
          const x = number(box.left - area.left), y = number(box.top - area.top), right = number(box.right - area.left), bottom = number(box.bottom - area.top);
          return `M ${x} ${y} H ${right} V ${bottom} H ${x} Z`;
        }).join(" ");
        const css = getComputedStyle(element);
        if (position === "static") put(`${selector}{position:relative!important}`);
        put(`${selector}::after{content:"";position:absolute;pointer-events:auto;background:transparent;z-index:0;left:${number(area.left - origin.left - (parseFloat(css.borderLeftWidth) || 0))}px;top:${number(area.top - origin.top - (parseFloat(css.borderTopWidth) || 0))}px;width:${number(area.right-area.left)}px;height:${number(area.bottom-area.top)}px;clip-path:path("${paths}")}`);
      }
      const current = new Set<Element>([document.documentElement, ...controls.map(control => control.element),
        ...document.querySelectorAll(scopeSelector)].filter(element => !element.matches(".v5-listening")));
      for (const element of observed) if (!current.has(element)) { resize.unobserve(element); observed.delete(element); if (element instanceof HTMLElement && !element.isConnected) delete element.dataset.v5PressId; }
      for (const element of current) if (!observed.has(element)) { resize.observe(element); observed.add(element); }
    }
    const mutations = new MutationObserver(records => {
      // Only changes to actual controls (or their visible containers) can
      // invalidate a press target. Timer and transcript mutations are not controls.
      const relevant = (node: Node) => node instanceof Element &&
        (node.matches(controlsSelector) || !!node.querySelector(controlsSelector));
      if (records.some(record => {
        const element = record.target instanceof Element ? record.target : record.target.parentElement;
        if (!element || element.closest("[hidden]")) return false;
        if (element.closest(controlsSelector)) return true;
        if (record.type === "childList") return [...record.addedNodes, ...record.removedNodes].some(relevant);
        return record.type === "attributes" && (record.attributeName === "data-hydrated" || relevant(element));
      })) schedule();
    });
    mutations.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ["class", "style", "hidden", "open", "data-open", "aria-expanded", "aria-modal", "data-v5-screen", "data-compact", "data-hydrated"] });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    document.fonts?.addEventListener("loadingdone", schedule);
    refresh();
    return () => {
      cancelAnimationFrame(frame); mutations.disconnect(); resize.disconnect();
      window.removeEventListener("resize", schedule); window.removeEventListener("scroll", schedule, true);
      document.fonts?.removeEventListener("loadingdone", schedule);
      for (const element of observed) if (element instanceof HTMLElement) delete element.dataset.v5PressId;
      style.remove();
    };
  }, []);
  return null;
}
