// Issue 345: where the back arrow on a sample's saved call goes. The page
// before it is the listening screen, and going back there would start a new
// sample, so the sample remembers where it started instead. Kept in memory
// only (like top-bar-store.ts): a reload empties it, and the arrow falls back
// to My calls, which is where an opened-from-the-list sample goes.

import { cleanPath } from "@/lib/route-path";

type SampleReturn = {
  /** Where the sample goes back to: My calls, Help, or the front page. */
  href: string;
  /** True from the moment a sample ends until the person leaves My calls. */
  ended: boolean;
};

let state: SampleReturn | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

/** Call beside each primeDemoAudio() on a link to /demo. Only /my-calls and /help are kept. */
export function rememberSampleStart(pathname: string) {
  const path = cleanPath(pathname);
  const href = path === "/my-calls" ? "/my-calls" : path === "/help" ? "/help" : "/";
  state = { href, ended: false };
  notify();
}

/** Call just before a sample's router.push to its saved call. */
export function sampleEnded() {
  if (state) {
    state = { ...state, ended: true };
    notify();
  }
}

/** Call when a real call starts, and when My calls opens. */
export function clearSampleReturn() {
  if (state) {
    state = null;
    notify();
  }
}

export const sampleReturnStore = {
  // getSnapshot must return a cached value or React re-renders in a loop.
  get: (): SampleReturn | null => state,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
