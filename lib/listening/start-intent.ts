// Issue 166: the microphone opens only after a press (or a reload of a call that is
// still live). The press leaves a one-shot token in this tab's sessionStorage; the
// listening screen spends it when the microphone opens. A bookmark, a restored tab,
// Back/Forward or a link opened later finds no token and goes to "One more step".

export const START_INTENT_KEY = "mch.startIntent";
/** A press counts only if /listening opens this soon after it. */
export const START_INTENT_MAX_AGE_MS = 60 * 1000;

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
