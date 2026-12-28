"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { FACTS } from "@/lib/facts/facts";

/** A usual note, with its "Be careful" tag: two lines, or three in a narrow column or at large text. */
const usualNote = (width: number, scale: number) => (width / scale < 420 ? 3 : 2) * 24.3 * scale + 25.5;
/** What a Be careful card usually quotes and says why, to know its height before it comes. Never shown. */
const USUAL_QUOTE = "“it will be cut off today if you hang up”";
const USUAL_WHY = "Real companies don't rush you like this.";
/** The cards keep room for the company facts we have, but for the few longest ones (designer, issue 417). */
const FACTS_THAT_FIT = 0.9;

export type RoomWords = { rowText: string; rowButton: string; watchFor: string; rule: string; calm: string; title: string; theySaid: string; todo: string };

/** An element with its children, for the hidden copies below. */
function make(tag: string, className: string, ...children: (string | Node)[]): HTMLElement {
  const el = document.createElement(tag);
  el.className = className;
  el.append(...children);
  return el;
}

/** The height a copy of `el` has where the card is, as wide as the card. */
function heightAt(space: HTMLElement, el: HTMLElement): number {
  el.style.cssText = `position: absolute; visibility: hidden; min-height: 0; animation: none; width: ${space.getBoundingClientRect().width}px`;
  el.setAttribute("aria-hidden", "true");
  space.parentElement!.append(el);
  const height = el.getBoundingClientRect().height + parseFloat(getComputedStyle(el).marginTop);
  el.remove();
  return height;
}

/**
 * The least height of a call card while the live words show (issue 465), as `--warn-room` on the screen,
 * and how many lines the live words may have (`data-strip-lines`, read by components/useBarFit.ts).
 *
 * Nothing moves when calm turns to Be careful (V4), and the live words take their room from space the
 * cards don't use. So calm and Be careful get one height: as much as leaves room for the label and a usual
 * note above the live words, and for the "I can't hear" row too (issue 435) where that still holds a usual
 * Be careful card. Be careful takes over the height calm had, whatever note came with it, and "Notes
 * below" says what is hidden (designer, PR 476).
 *
 * No more than the words can need, or the cards stand half empty on a large screen: the calm card's own height,
 * or Be careful's with a fact from our list, whichever is taller. The facts are measured, so a new one counts.
 *
 * Where two lines of live words would make the notes move and one makes them move less, there is one line,
 * from the start of the call. Both are settled once for a screen, text size and language.
 */
export function useWarningRoom(
  rootRef: RefObject<HTMLElement | null>,
  { on, level, card, words }: { on: boolean; level: string; card: string; words: RoomWords },
  contentKey: string,
): void {
  const kept = useRef<{ key: string; lines: string; withRow: boolean; room: number; need: number; calm: boolean } | null>(null);
  const said = useRef(words);
  said.current = words;
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !on) return;
    const html = document.documentElement;

    let frame = 0;
    const measure = () => {
      frame = 0;
      const strip = root.dataset.strip;
      const body = root.querySelector<HTMLElement>("[data-listening-body]");
      const space = root.querySelector<HTMLElement>(".v4-warn");
      const cards = root.querySelectorAll<HTMLElement>(".v4-warn, .v4-not-hearing");
      const list = root.querySelector<HTMLElement>("[data-testid=note-scroll]");
      const live = root.querySelector<HTMLElement>('.said-now[data-place="bar"] .said-now-words');
      if (!body || !space || !list || !live || (strip !== "1" && strip !== "2")) return;
      const key = [window.innerWidth, window.innerHeight, html.dataset.textStep, html.dataset.contrast, html.lang].join("|");
      const same = kept.current?.key === key ? kept.current : null;
      if (same?.calm && level === "careful") return void root.style.setProperty("--warn-room", `${same.room}px`);

      const w = said.current;
      const top = space.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
      // From the end of the last card, or the row under it, to the notes: the label and its gaps.
      const heading = list.getBoundingClientRect().top - cards[cards.length - 1].getBoundingClientRect().bottom;
      const notes = list.querySelectorAll<HTMLElement>("[data-testid=note]");
      const scale = parseFloat(getComputedStyle(html).getPropertyValue("--text-scale")) || 1;
      const ends = getComputedStyle(list);
      const note = Math.max(usualNote(space.getBoundingClientRect().width, scale), notes[notes.length - 1]?.getBoundingClientRect().height ?? 0) + parseFloat(ends.paddingTop) + parseFloat(ends.paddingBottom);
      const line = parseFloat(getComputedStyle(live).lineHeight);
      /** The room for the card with one line of live words; two take one line more. */
      const one = body.clientHeight + (strip === "2" ? line : 0) - top - heading - note;
      const row = heightAt(space, make("div", "v4-not-hearing", make("i", "v4-not-hearing-mark"), make("span", "", w.rowText), make("button", "", w.rowButton)));
      const carefulWith = (why: string, whyClass: string) => heightAt(
        space,
        make("div", "v4-card v4-careful", make("h2", "v4-careful-head", make("i", "v4-not-hearing-mark"), w.title),
          make("div", "reason", make("div", "reason-item", make("p", "reason-quote", w.theySaid, make("b", "", USUAL_QUOTE)), make("p", whyClass, why))),
          make("p", "what-to-do v4-careful-todo", w.todo)),
      );
      const careful = carefulWith(USUAL_WHY, "reason-why");
      const calm = heightAt(space, make("div", "v4-card v4-tip", make("div", "v4-tip-label", w.watchFor), make("p", "v4-tip-rule", w.rule), make("p", "v4-tip-calm", w.calm)));

      // Same windows as the strip rule: width and height both at least 500. A shorter window keeps the 344px cap.
      const most = window.innerWidth >= 500 && window.innerHeight >= 500
        ? Infinity
        : parseFloat(getComputedStyle(root).getPropertyValue("--v4-warn-h")) || Infinity;
      const moves = (room: number) => Math.max(0, careful - Math.max(calm, Math.min(room, most)));
      const lines = same?.lines ?? (moves(one) < moves(one - line) ? "1" : "2");
      const room = lines === "1" ? one : one - line;
      const withRow = room - row >= careful;
      // The designer kept the phone layout; only wider screens cap their room to the facts.
      const need = window.innerWidth < 500
        ? Infinity
        : same?.need ?? Math.ceil(Math.max(
            calm,
            careful,
            FACTS.map((f) => carefulWith(f.says, "reason-why reason-fact"))
              .sort((a, b) => a - b)[Math.ceil(FACTS.length * FACTS_THAT_FIT) - 1],
          ));
      const now = Math.max(0, Math.min(need, Math.floor(withRow ? room - row : room)));
      const next = same && same.withRow === withRow ? Math.min(same.room, now) : now;
      kept.current = { key, lines, withRow, room: next, need, calm: level !== "careful" };
      root.style.setProperty("--warn-room", `${next}px`);
      if (root.dataset.stripLines !== lines) root.dataset.stripLines = lines;
    };

    // After a resize or a text step, the bar and the live words settle first.
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    const sizes = new ResizeObserver(schedule);
    sizes.observe(root);
    const settings = new MutationObserver(schedule);
    settings.observe(html, { attributes: true, attributeFilter: ["data-text-step", "data-contrast", "lang"] });
    // The live words settle on their lines after this ran.
    settings.observe(root, { attributes: true, attributeFilter: ["data-strip"] });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      sizes.disconnect();
      settings.disconnect();
    };
  }, [rootRef, on, level, card, contentKey]);
}

/**
 * While a Be careful card is up it never gets shorter, whichever reason it shows (designer, issue 477): the
 * reason keeps the room of the tallest one before it. The room is on the card's own element, so it is gone in
 * the same instant as the card. A new screen or text size starts again from the reason that is showing.
 */
export function useTallestReason(cardRef: RefObject<HTMLElement | null>, on: boolean, reason: string): void {
  const kept = useRef({ screen: "", before: 0, reason: "", height: 0 });
  useLayoutEffect(() => {
    const el = on ? cardRef.current?.querySelector<HTMLElement>(".reason") : null;
    if (!el) {
      kept.current = { screen: "", before: 0, reason: "", height: 0 };
      return;
    }
    const html = document.documentElement;
    const hold = () => {
      const screen = [window.innerWidth, window.innerHeight, html.dataset.textStep, html.dataset.contrast, html.lang].join("|");
      const was = kept.current;
      const before = was.screen !== screen ? 0 : was.reason === reason ? was.before : Math.max(was.before, was.height);
      // Its own words' height: the box itself may be holding room.
      const height = el.firstElementChild?.getBoundingClientRect().height ?? 0;
      kept.current = { screen, before, reason, height };
      const room = before > height ? `${before}px` : "";
      if (el.style.minHeight !== room) el.style.minHeight = room;
    };
    hold();
    const sizes = new ResizeObserver(hold);
    if (el.firstElementChild) sizes.observe(el.firstElementChild);
    window.addEventListener("resize", hold);
    return () => {
      sizes.disconnect();
      window.removeEventListener("resize", hold);
    };
  }, [cardRef, on, reason]);
}
