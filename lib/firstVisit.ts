// First-visit state, stored on this device. Same "mch." prefix as the
// readability settings. Set when the person leaves Welcome the first time
// ("Save and continue" or "Skip for now"); edit mode never reads or writes it.

import { privacyMemoryOnly } from "./privacy/visit";

export const FIRST_VISIT_KEY = "mch.firstVisitDone";
let enteredThisVisit = false;

export function isFirstVisitDone(): boolean {
  if (enteredThisVisit) return true;
  if (privacyMemoryOnly()) return false;
  try {
    return window.localStorage.getItem(FIRST_VISIT_KEY) === "1";
  } catch {
    // Storage blocked: do not trap the person on Welcome forever.
    return true;
  }
}

export function markFirstVisitDone(): void {
  enteredThisVisit = true;
  if (privacyMemoryOnly()) return;
  try {
    window.localStorage.setItem(FIRST_VISIT_KEY, "1");
  } catch {
    // Storage blocked: nothing to remember, carry on.
  }
}
