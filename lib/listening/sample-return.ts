// Issue 345: where the back arrow on a sample's saved call goes. The page
// before it is the listening screen, and going back there would start a new
// sample, so the sample remembers where it started instead. Kept in the tab
// only (sessionStorage, like top-bar-store.ts is kept in memory): another tab
// never sees it, and the arrow falls back to My calls, which is where an
// opened-from-the-list sample goes. The tab copy matters because the sample
// flow crosses full page loads.

type SampleReturn = {
  /** Where the sample goes back to: My calls, Help, or the front page. */
  href: string;
  /** True from the moment a sample ends until the person leaves My calls. */
  ended: boolean;
};

const STORAGE_KEY = "mch.sampleReturn";

// undefined until the first read in this page load; getSnapshot must return a
// cached value or React re-renders in a loop.
let state: SampleReturn | null | undefined;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

function current(): SampleReturn | null {
  if (state === undefined) state = readStored();
  return state;
}

function readStored(): SampleReturn | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SampleReturn>;
    if (typeof parsed.href !== "string" || typeof parsed.ended !== "boolean") return null;
    return { href: parsed.href, ended: parsed.ended };
  } catch {
    return null;
  }
}

/** Call beside each primeDemoAudio() on a link to /demo. Only /my-calls and /help are kept. */
export function rememberSampleStart(pathname: string) {
  const href = pathname === "/my-calls" ? "/my-calls" : pathname === "/help" ? "/help" : "/";
  state = { href, ended: false };
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage off: the in-memory copy still covers the no-reload flow.
  }
  notify();
}

/** Call just before a sample's router.push to its saved call. */
export function sampleEnded() {
  const now = current();
  if (now) {
    state = { ...now, ended: true };
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Storage off: the in-memory copy still covers the no-reload flow.
    }
    notify();
  }
}

/** Call when a real call starts, and when My calls opens. */
export function clearSampleReturn() {
  if (current()) {
    state = null;
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage off: nothing stored to remove.
    }
    notify();
  }
}

export const sampleReturnStore = {
  get: (): SampleReturn | null => (typeof window === "undefined" ? state ?? null : current()),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
