// Slice 11: production sample-call demo entry flag (sessionStorage).

const PENDING_KEY = "mch.demoSamplePending";
const QUERY_KEY = "demoSample";

export function markDemoSamplePending(): void {
  sessionStorage.setItem(PENDING_KEY, "1");
}

/** True when this navigation should play the public sample (query or pending flag). */
export function isDemoSampleEntry(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.get(QUERY_KEY) === "1" || sessionStorage.getItem(PENDING_KEY) === "1";
}

/** After the demo audio source is open, drop entry markers so reload does not re-trigger. */
export function clearDemoSampleEntry(): void {
  sessionStorage.removeItem(PENDING_KEY);
  const url = new URL(window.location.href);
  if (!url.searchParams.has(QUERY_KEY)) return;
  url.searchParams.delete(QUERY_KEY);
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState({}, "", next);
}