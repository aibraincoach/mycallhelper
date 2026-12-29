// The cue and its fade may sit on plain text, never on the hit area of a
// control. This applies to the page, the scrollable sheets and live calls.
const CONTROL_SELECTOR = [
  "a[href]", "button", "input", "select", "textarea", "label[for]", "label:has(input)",
  "[role=button]", "[role=checkbox]", "[role=switch]", "[role=tab]", "[role=menuitem]",
  "[data-v5-list-row]", "[data-testid='call-row']",
].join(",");

export function cueCoversControl(scope: Element, stripTop: number, edge: number, fixedDock?: HTMLElement | null): boolean {
  for (const control of scope.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)) {
    if (fixedDock?.contains(control) || control.closest("[data-testid='more-below'], [inert], [hidden], .visually-hidden")) continue;
    const style = getComputedStyle(control);
    if (style.visibility !== "visible") continue;
    // A nested notes panel or clipped menu may hide a control completely.
    // Do not clip to the scope itself: the caller's edge includes any row
    // already reserved, so it can choose the same mode after remeasurement.
    let clipTop = -Infinity;
    let clipBottom = Infinity;
    for (let parent = control.parentElement; parent && parent !== scope; parent = parent.parentElement) {
      if (!/^(auto|scroll|hidden|clip)$/.test(getComputedStyle(parent).overflowY)) continue;
      const rect = parent.getBoundingClientRect();
      clipTop = Math.max(clipTop, rect.top);
      clipBottom = Math.min(clipBottom, rect.bottom);
    }
    for (const rect of control.getClientRects()) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      // Text links get a centred press extension up to 48px per line; the
      // cue also reserves that extension before the press-area observer runs.
      const expansion = control.matches("a[href], button") ? Math.max(0, (48 - rect.height) / 2) : 0;
      const top = Math.max(rect.top - expansion, clipTop);
      const bottom = Math.min(rect.bottom + expansion, clipBottom);
      if (bottom > top && bottom > stripTop && top < edge) return true;
    }
  }
  return false;
}
