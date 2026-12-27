// Issue 393: ask the browser to keep saved calls. A refusal or a missing API
// never blocks saving or the next call. Asked once per page.

let asked = false;

export async function askBrowserToKeepCalls(): Promise<void> {
  if (asked) return;
  asked = true;
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.persist) return;
    await navigator.storage.persist();
  } catch {
    // The browser may refuse or throw. Saved calls still work.
  }
}
