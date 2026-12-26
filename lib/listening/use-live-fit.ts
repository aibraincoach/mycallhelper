"use client";

// The live drop orders (slice 07 wave C). Re-fits the pinned block on every
// resize, text-size step, contrast change and state change: starts from no
// drops and applies the steps for the current state only until the block
// fits (lib/listening/fit.ts). Never touches the never-dropped lines; if the
// block still overflows after the last step, it logs the measurement in
// development rather than shrink anything.

import { useLayoutEffect, type RefObject } from "react";
import { ALL_DROP_CLASSES, chooseDrops, stepsFor, type Level, type Surface } from "./fit";

export const PHONE_QUERY = "(max-width: 499px)";
/** The two-column layout (globals.css): wide and landscape. */
export const WIDE_QUERY = "(min-width: 1000px) and (min-aspect-ratio: 1/1)";

function surfaceNow(): Surface {
  if (window.matchMedia(PHONE_QUERY).matches) return "phone";
  return window.matchMedia(WIDE_QUERY).matches ? "wide" : "stacked";
}

/** Slice 26 review: an element whose own content is cut off at the side (a one-line text too long). */
export function clippedSideways(el: Element): boolean {
  return el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1;
}

/**
 * The screen overflows if anything is cut off, or the pinned block (Advice) needs scrolling.
 * `noteLines`: how many lines of the newest note must show (the whole note if shorter).
 */
export function overflows(root: HTMLElement, noteLines = 1): boolean {
  if (root.scrollHeight > root.clientHeight + 1 || root.scrollWidth > root.clientWidth + 1) return true;
  // The document body (advice + notes) must fit between the header and the live strip.
  const body = root.querySelector<HTMLElement>("[data-listening-body]");
  if (body && (body.scrollHeight > body.clientHeight + 1 || body.scrollWidth > body.clientWidth + 1)) return true;
  const advice = root.querySelector<HTMLElement>("[data-advice]");
  if (advice && advice.scrollHeight > advice.clientHeight + 1) return true;
  // Slice 26 (designer): nothing inside the advice may scroll inside itself either.
  if (advice) {
    for (const el of advice.querySelectorAll<HTMLElement>("*")) {
      if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
      // Slice 26 review: nor may a one-line text be cut off at the side.
      if (clippedSideways(el)) return true;
    }
  }
  const notes = root.querySelector<HTMLElement>("[data-notes]");
  if (notes && getComputedStyle(notes).display !== "none") {
    // Notes must keep their floor: a squeezed Notes box, or a note area with
    // less than one full line, counts as overflow (packet §7, the newest line).
    if (notes.scrollHeight > notes.clientHeight + 1) return true;
    const scroll = notes.querySelector<HTMLElement>("[data-testid=note-scroll]");
    const line = parseFloat(getComputedStyle(notes).lineHeight);
    // Slice 65 (issue 164, designer ruling 15:46Z): on screens under 520px tall at 175%+ while
    // the reminder shows, Notes shrink to their tabs row (the note area is hidden on purpose),
    // so it does not count as overflow; the notes themselves keep being written.
    const shrunkToTabs = scroll !== null && getComputedStyle(scroll).display === "none";
    // The list is anchored to the bottom: the newest lines plus the note's 8px bottom padding.
    if (scroll && !shrunkToTabs && Number.isFinite(line)) {
      const notes = scroll.querySelectorAll<HTMLElement>("[data-testid=note]");
      const newest = notes[notes.length - 1];
      const noteH = newest ? newest.getBoundingClientRect().height : Infinity;
      const need = Math.min(noteLines * line + 8, noteH);
      if (scroll.clientHeight + 1 < Math.max(line + 8, need)) return true;
    }
  }
  return false;
}

export function useLiveFit(rootRef: RefObject<HTMLElement | null>, level: Level, contentKey: string): void {
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let frame = 0;
    /** What the live words left: their lines, and the height kept for the card. */
    const left = () => `${root.dataset.strip}|${root.style.getPropertyValue("--warn-room")}`;
    let measured = "";

    const refit = () => {
      frame = 0;
      measured = left();
      // Measured afresh: "false" lays a problem card and the notes out in one scroll, which always
      // overflows, so it would never turn back to "true" (issue 465).
      delete root.dataset.fits;
      const reminderShowing = root.dataset.reminder === "on";
      const problemShowing = root.dataset.problem === "on";
      const quietShowing = root.dataset.quietCard === "on";
      const surface = surfaceNow();
      // Slice 26 review: on a phone in calm the advice comes before old notes, but the
      // newest note keeps two lines (or all of it if shorter); one last line is cut off.
      const noteLines = level === "ok" && surface === "phone" ? 2 : 1;
      const steps = stepsFor(level, surface, reminderShowing, problemShowing, quietShowing);
      // Issue 435: the "I can't hear the call right now" row is measured as if it weren't there. A
      // warning never gives up its own words ("Ask who they are…") to make room for it.
      const extra = root.querySelector<HTMLElement>("[data-fit-skip]");
      // Out of the flow with no height, never display: none, so "Try again" keeps the focus.
      if (extra) extra.style.cssText = "position: absolute; height: 0; min-height: 0; margin: 0; padding: 0; border: 0; overflow: hidden";
      const result = chooseDrops(steps, (applied) => {
        root.classList.remove(...ALL_DROP_CLASSES, "shrink-notes");
        if (applied.length) root.classList.add(...applied);
        return !overflows(root, noteLines);
      });
      // Designer ruling 16:35Z on PR 183: on screens up to 359px wide and 600px tall, at 175%+
      // (steps 3-4), if the advice still doesn't fit after its own drop steps, the Notes shrink
      // to their tabs row and the advice takes the height (calm with the reminder, Be careful,
      // a problem card). Notes return as soon as the advice fits again; calm without the
      // reminder and STOP are not affected. Notes are always the last step.
      const stepNow = document.documentElement.getAttribute("data-text-step");
      const shrinkEligible =
        window.matchMedia("(max-width: 359px) and (max-height: 600px)").matches &&
        (stepNow === "3" || stepNow === "4") &&
        level !== "stop" &&
        (level === "careful" || problemShowing || (level === "ok" && reminderShowing));
      const applied = [...result.applied];
      let fits = result.fits;
      if (!fits && shrinkEligible) {
        root.classList.add("shrink-notes");
        if (!overflows(root, noteLines)) {
          fits = true;
          applied.push("shrink-notes");
        } else {
          root.classList.remove("shrink-notes");
        }
      }
      if (extra) extra.style.cssText = "";
      root.dataset.drops = applied.join(" ");
      root.dataset.fits = String(fits);
      if (!fits) root.classList.remove("shrink-notes");
      if (!fits && process.env.NODE_ENV !== "production") {
        const advice = root.querySelector<HTMLElement>("[data-advice]");
        console.warn(
          `[listening fit] still overflows after every drop step: state ${level}, ` +
            `screen ${root.clientWidth}x${root.clientHeight} (content ${root.scrollWidth}x${root.scrollHeight}), ` +
            `advice ${advice?.clientHeight ?? 0}/${advice?.scrollHeight ?? 0}, drops "${applied.join(" ")}"`,
        );
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(refit);
    };

    refit();
    const resize = new ResizeObserver(schedule);
    resize.observe(root);
    const attrs = new MutationObserver(schedule);
    attrs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step", "data-contrast"] });
    // Slice 47: parts of the screen show or hide in their own React render after a text step
    // (the Notes tabs hide on a phone at 175%+ during a warning). A refit that ran before that
    // render measured the old layout and was never redone; re-fit when one shows or hides.
    // Drop steps use classes, not `hidden`, so a refit never triggers itself.
    const shown = new MutationObserver(schedule);
    shown.observe(root, { subtree: true, attributes: true, attributeFilter: ["hidden"] });
    // The live words settle their lines, and the card its height, after this ran (components/useBarFit.ts,
    // lib/listening/use-warning-room.ts, issue 465).
    const words = new MutationObserver(() => {
      if (left() !== measured) schedule();
    });
    words.observe(root, { attributes: true, attributeFilter: ["data-strip", "style"] });
    const queries = [window.matchMedia(PHONE_QUERY), window.matchMedia(WIDE_QUERY)];
    for (const q of queries) q.addEventListener("change", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resize.disconnect();
      attrs.disconnect();
      shown.disconnect();
      words.disconnect();
      for (const q of queries) q.removeEventListener("change", schedule);
    };
  }, [rootRef, level, contentKey]);
}
