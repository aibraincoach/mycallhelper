// Issue 166: the microphone opens only after a press (or a reload of a call that is
// still live). The press leaves a one-shot token in this tab's sessionStorage; the
// listening screen spends it when the microphone opens. A bookmark, a restored tab,
// Back/Forward or a link opened later finds no token and goes to "One more step".

import { cleanPath } from "@/lib/route-path";

export const START_INTENT_KEY = "mch.startIntent";
/** A press counts only if /listening opens this soon after it. */
export const START_INTENT_MAX_AGE_MS = 60 * 1000;

// A press is for the navigation it starts, never for a history entry: any Back or
// Forward in this tab spends it (the press and the reload, issue 190), even if the
// listening screen never mounted.
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => spendStart());
}

/** Called just before each press navigates to /listening (Start listening, Continue, Try again). */
export function markStartIntent(): void {
  try {
    sessionStorage.setItem(START_INTENT_KEY, String(Date.now()));
  } catch {
    // No sessionStorage: the press then lands on "One more step", which asks again.
  }
}

/** True if this tab holds a fresh token. Reads only: the token is spent by clearStartIntent. */
export function hasStartIntent(now: number = Date.now()): boolean {
  try {
    const at = Number(sessionStorage.getItem(START_INTENT_KEY));
    return Number.isFinite(at) && at > 0 && now - at >= 0 && now - at < START_INTENT_MAX_AGE_MS;
  } catch {
    return false;
  }
}

/**
 * Spends the token. The listening screen calls this once its start has committed
 * (the microphone opened, or failed), not when it first looks: in development React
 * runs the mount effect twice, and the first run is thrown away.
 */
export function clearStartIntent(): void {
  try {
    sessionStorage.removeItem(START_INTENT_KEY);
  } catch {
    // Nothing to spend.
  }
}

// A reload of /listening during a live call may resume it without a press (N8), but
// only once per page load: Back then Forward later in the same page is not a reload,
// whatever the page's navigation entry still says.
let reloadSpent = false;

/** True if this page was loaded by reloading /listening, and that reload is not yet spent. */
export function isReloadOfListening(): boolean {
  if (reloadSpent) return false;
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    return nav?.type === "reload" && cleanPath(new URL(nav.name).pathname) === "/listening";
  } catch {
    return false;
  }
}

/** Spends both the press and the reload: the next start needs a new press. */
export function spendStart(): void {
  reloadSpent = true;
  clearStartIntent();
}
