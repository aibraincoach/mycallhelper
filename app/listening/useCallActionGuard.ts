import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from "react";

const SETTLE_MS = 600;
const SELECTOR = "[data-call-action]";
type Position = { x: number; y: number; width: number; height: number; readyAt: number };

function actionAt(target: EventTarget | null) {
  return target instanceof Element ? target.closest<HTMLElement>(SELECTOR) : null;
}

/** A press belongs to the action where it began. The end slot is one action,
 * even as Stop listening changes to I hung up. Newly arrived or relocated
 * alternatives cannot receive a stray second press during their transition. */
export function useCallActionGuard(root: RefObject<HTMLDivElement | null>, heldWarning?: boolean) {
  // Saved calls guard only the transition from a held result to a warning.
  // Live call slots continue to guard every new or moved action.
  const savedCall = heldWarning !== undefined;
  const previousWarning = useRef(false);
  const positions = useRef(new Map<string, Position>());
  const pressed = useRef<string | null | undefined>(undefined);
  const measure = (guardMoves: boolean) => {
    const actions = root.current?.querySelectorAll<HTMLElement>(SELECTOR);
    if (!actions) return;
    const now = Date.now();
    const current = new Map<string, Position>();
    for (const el of actions) {
      const key = el.dataset.callAction!;
      const rect = el.getBoundingClientRect();
      let x = rect.x;
      let y = rect.y;
      // A deliberate scroll is not a slot change. Measure relative to its
      // scroll content, while pinned controls stay in viewport coordinates.
      for (let parent = el.parentElement; parent && parent !== root.current; parent = parent.parentElement) {
        x += parent.scrollLeft;
        y += parent.scrollTop;
      }
      if (savedCall && root.current) {
        const page = root.current.getBoundingClientRect();
        x -= page.x;
        y -= page.y;
      }
      const { width, height } = rect;
      const old = positions.current.get(key);
      const moved = !old || Math.abs(old.x - x) > 1 || Math.abs(old.y - y) > 1 || Math.abs(old.width - width) > 1 || Math.abs(old.height - height) > 1;
      current.set(key, { x, y, width, height, readyAt: moved && guardMoves ? now + SETTLE_MS : old?.readyAt ?? now });
    }
    positions.current = current;
  };
  useLayoutEffect(() => {
    measure(!savedCall || (!!heldWarning && !previousWarning.current));
    previousWarning.current = !!heldWarning;
  });
  return {
    onPointerDownCapture(event: PointerEvent<HTMLDivElement>) {
      pressed.current = actionAt(event.target)?.dataset.callAction ?? null;
    },
    onPointerCancelCapture() { pressed.current = undefined; },
    onClickCapture(event: MouseEvent<HTMLDivElement>) {
      const key = actionAt(event.target)?.dataset.callAction;
      const original = pressed.current;
      if (event.detail !== 0) pressed.current = undefined;
      if (!key) return;
      measure(!savedCall);
      const crossed = event.detail !== 0 && original !== undefined && original !== key;
      const settling = key !== "end" && Date.now() < (positions.current.get(key)?.readyAt ?? Infinity);
      if (crossed || settling) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
}
