// Issue 393: ask the browser to keep saved calls. A refusal, a throw, or a
// missing API never blocks My calls or the next call. Asked once per page.
// Firefox shows a popup for this ask, so Gecko is skipped. Firefox on iPhone
// is WebKit and silent, so it may ask.

let asked = false;

function isGeckoFirefox(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (ua.includes("Firefox/")) return true;
  try {
    return typeof CSS !== "undefined" && CSS.supports("(-moz-appearance: none)");
  } catch {
    return false;
  }
}

export async function askBrowserToKeepCalls(): Promise<void> {
  if (asked) return;
  asked = true;
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) return;
    if (isGeckoFirefox()) return;
    if (navigator.storage.persisted) {
      const already = await navigator.storage.persisted();
      if (already) return;
    }
    await navigator.storage.persist();
  } catch {
    // The browser may refuse or throw. Saved calls still work.
  }
}

/** A finished real call: not a sample, and listening has ended. */
export function hasFinishedRealCall(
  calls: Array<{ demo?: boolean; hungUp?: boolean; about?: string[]; summaryFailed?: boolean }>,
): boolean {
  return calls.some(
    (call) =>
      call.demo !== true &&
      (call.hungUp === true || (call.about?.length ?? 0) > 0 || call.summaryFailed === true),
  );
}
