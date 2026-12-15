// First-visit state, stored on this device. Same "mch." prefix as the
// readability settings. Set when the person leaves Welcome the first time
// ("Save and continue" or "Skip for now"); edit mode never reads or writes it.

export const FIRST_VISIT_KEY = "mch.firstVisitDone";

export function isFirstVisitDone(): boolean {
  try {
    return window.localStorage.getItem(FIRST_VISIT_KEY) === "1";
  } catch {
    // Storage blocked: do not trap the person on Welcome forever.
    return true;
  }
}

export function markFirstVisitDone(): void {
  try {
    window.localStorage.setItem(FIRST_VISIT_KEY, "1");
  } catch {
    // Storage blocked: nothing to remember, carry on.
  }
}
