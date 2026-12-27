// On-device storage for My Call Helper.
//
// One IndexedDB database, `mycallhelper` v1, with three stores:
//   calls    — one record per call, keyed by `id`
//   helper   — the single helper record, keyed "current"
//   settings — a mirror of the two readability settings, keyed "current"
//
// No dependency: a small promise wrapper around IndexedDB is enough.

import { clampHelperName } from "@/lib/helper";
import type { ContrastMode } from "./settings";
import type { ShownFact } from "./facts/facts";
import { mergeVerdict } from "./summary/merge-verdict";
import { isQuoteInText } from "./server/scam-check/rules";

export type Verdict = "ok" | "careful" | "stop";

export type CallReason = {
  quote: string;
  why: string;
  fact?: ShownFact;
};

/** One completed turn of the call, with its seconds from the call start. */
export type CallSegment = {
  at: number;
  text: string;
};

export type CallRecord = {
  id: string;
  /** ISO 8601 timestamp of when the call started. */
  startTime: string;
  /** Length of the call in seconds. */
  length: number;
  title: string;
  /** Three to five bullets from the summary model (packet §4.7). */
  about: string[];
  notes: string[];
  /** Warm boards (issue 242): seconds from the call start when each note appeared; aligned with notes. */
  noteTimes?: number[];
  fullText: string;
  /** One entry per completed turn, in order (issue 281). Older calls have none. */
  segments?: CallSegment[];
  verdict: Verdict;
  reasons: CallReason[];
  /** Checkbox state for each "what to do next" item, keyed by item text. */
  todoStates: Record<string, boolean>;
  falseAlarm: boolean;
  /** True when the person ended with "I hung up" (slice 07 wave C). */
  hungUp: boolean;
  /** Set when the summary route failed after listening ended. */
  summaryFailed?: boolean;
  /** Issue 378: a check answered during the call. Missing: no check answered (never checked). */
  checked?: boolean;
  /** Length of the finished text when the last answered check was sent. Missing on older records. */
  checkedUpTo?: number;
  /** Slice 11: sample demo calls must not trigger helper email. */
  demo?: boolean;
  /** ISO timestamp when the helper was emailed successfully (STOP or summary). */
  helperEmailedAt?: string;
  /** Set when the latest helper-email attempt failed (does not clear a prior success). */
  helperEmailFailed?: boolean;
  /** Issue 148: ISO time of the last note or text written while listening (resume cut-off). */
  lastActiveAt?: string;
  /** Slice 49 (issue 14): the language the call was heard in; the helper email uses it. Missing: English. */
  lang?: "en" | "fr" | "es";
};

function normalizeCall(record: CallRecord): CallRecord {
  return {
    ...record,
    about: record.about ?? [],
    /** Issue 442: old saved calls may have no fullText field at all. */
    fullText: record.fullText ?? "",
    hungUp: record.hungUp ?? false,
    notes: record.notes ?? [],
    reasons: record.reasons ?? [],
    todoStates: record.todoStates ?? {},
    demo: record.demo ?? false,
  };
}

export type HelperRecord = {
  name: string;
  email: string;
  phone: string;
  /** Slice 53 (issue 171): the person's own first name, for the helper email. Optional. */
  personFirstName?: string;
};

export type StoredSettings = {
  textStep: number;
  contrast: ContrastMode;
};

const DB_NAME = "mycallhelper";
const DB_VERSION = 1;
const CALLS = "calls";
const HELPER = "helper";
const SETTINGS = "settings";
const SINGLE_KEY = "current";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is not available in this browser."));
  }
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(CALLS)) {
          db.createObjectStore(CALLS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(HELPER)) {
          db.createObjectStore(HELPER);
        }
        if (!db.objectStoreNames.contains(SETTINGS)) {
          db.createObjectStore(SETTINGS);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("Could not open the database."));
    });
  }
  return dbPromise;
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Database request failed."));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Database transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("Database transaction was aborted."));
  });
}

// ---- calls -------------------------------------------------------------

export async function getAllCalls(): Promise<CallRecord[]> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readonly");
  const calls = await requestResult(tx.objectStore(CALLS).getAll() as IDBRequest<CallRecord[]>);
  return calls.map(normalizeCall).sort((a, b) => b.startTime.localeCompare(a.startTime));
}

export async function getCall(id: string): Promise<CallRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readonly");
  const record = await requestResult(tx.objectStore(CALLS).get(id) as IDBRequest<CallRecord | undefined>);
  return record ? normalizeCall(record) : undefined;
}

export async function putCall(call: CallRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  tx.objectStore(CALLS).put(normalizeCall(call));
  await txDone(tx);
}

/**
 * #80 Part B: a sample that never reached its summary (the tab was closed or
 * left mid-sample). A finished sample has `about` from its summary, or
 * `summaryFailed`. The title is no guide: a sample is "Sample call" from the start.
 */
export function isUnfinishedSample(call: CallRecord): boolean {
  return call.demo === true && call.about.length === 0 && !call.summaryFailed;
}

/** Leftover samples older than this are deleted when My calls loads (another tab may still be playing a newer one). */
export const LEFTOVER_SAMPLE_AGE_MS = 10 * 60 * 1000;

/**
 * Deletes unfinished samples, except `keepId`, that started at least `olderThanMs`
 * ago (0: whatever their age). Never touches real calls or finished samples.
 * Returns the ids deleted.
 */
export async function deleteUnfinishedSamples(options: { keepId?: string; olderThanMs?: number; now?: number } = {}): Promise<string[]> {
  const now = options.now ?? Date.now();
  const olderThan = options.olderThanMs ?? 0;
  const doomed = (await getAllCalls()).filter((c) => {
    if (c.id === options.keepId || !isUnfinishedSample(c)) return false;
    const started = Date.parse(c.startTime);
    return olderThan === 0 || (Number.isFinite(started) && now - started >= olderThan);
  });
  if (!doomed.length) return [];
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  for (const c of doomed) tx.objectStore(CALLS).delete(c.id);
  await txDone(tx);
  return doomed.map((c) => c.id);
}

export async function deleteCall(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  tx.objectStore(CALLS).delete(id);
  await txDone(tx);
}

/**
 * Append one note to a call, read-modify-write inside a single transaction.
 *
 * Each note is its own committed write, so a call interrupted mid-way loses at
 * most the note that was in flight — never the notes already written.
 */
export async function appendNote(callId: string, note: string, atSeconds?: number): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) {
    // Issue 242: the note's elapsed time, aligned with its index in `notes`.
    let noteTimes = existing.noteTimes;
    if (atSeconds !== undefined) {
      noteTimes = [...(existing.noteTimes ?? [])];
      noteTimes[existing.notes.length] = Math.max(0, Math.round(atSeconds));
    }
    store.put({
      ...existing,
      notes: [...existing.notes, note],
      ...(noteTimes ? { noteTimes } : {}),
      lastActiveAt: new Date().toISOString(),
    });
  }
  await txDone(tx);
}

/**
 * Append one completed piece of the word-for-word text to a call, in the
 * same single-transaction pattern as appendNote: each piece is its own
 * committed write, so an interruption loses at most the piece in flight.
 * Pieces are joined with a space in `fullText` (kept for search), and each
 * also becomes one `segments` entry at `atSeconds` from the call start.
 */
export async function appendFullText(callId: string, text: string, atSeconds = 0): Promise<void> {
  const piece = text.trim();
  if (!piece) return;
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) {
    // An old-shape call has words but no segments yet: keep them as the first row.
    const prior: CallSegment[] = existing.segments ?? (existing.fullText.trim() ? [{ at: 0, text: existing.fullText.trim() }] : []);
    const at = Math.max(0, Math.round(atSeconds));
    store.put({
      ...existing,
      fullText: existing.fullText ? `${existing.fullText} ${piece}` : piece,
      segments: [...prior, { at, text: piece }],
      lastActiveAt: new Date().toISOString(),
    });
  }
  await txDone(tx);
}

/**
 * The transcript rows for a call: its stored segments, or an old call's
 * fullText as one row at 0:00 (issue 281).
 */
export function callSegments(call: Pick<CallRecord, "segments" | "fullText">): CallSegment[] {
  if (call.segments && call.segments.length) return call.segments;
  const text = (call.fullText ?? "").trim();
  return text ? [{ at: 0, text }] : [];
}

/** Record how long the call was, in seconds (when listening stops). */
export async function setCallLength(callId: string, lengthSeconds: number): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) store.put({ ...normalizeCall(existing), length: Math.max(0, Math.round(lengthSeconds)) });
  await txDone(tx);
}

/** Persist in-call verdict before navigating to summary (slice 07 wave C). */
export async function setCallOutcome(
  callId: string,
  outcome: { verdict: Verdict; reasons: CallReason[]; falseAlarm: boolean; checked?: boolean; checkedUpTo?: number },
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) {
    const base = normalizeCall(existing);
    // Issue 384: the live check already kept only quotes that were in the words it heard,
    // including a line still being spoken. fullText holds completed lines only, so checking
    // it here would blank a real quote. A finished call is checked again when it is read.
    store.put({ ...base, ...outcome });
  }
  await txDone(tx);
}

export async function setHungUp(callId: string, hungUp: boolean): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) store.put({ ...normalizeCall(existing), hungUp });
  await txDone(tx);
}

export type SummaryFields = {
  title: string;
  about: string[];
  verdict: Verdict;
  reasons: CallReason[];
  todo: string[];
};

const VERDICT_RANK: Record<Verdict, number> = { ok: 0, careful: 1, stop: 2 };

/** At most this many warning signs are kept when in-call and summary reasons are combined (#97). */
export const MAX_KEPT_REASONS = 5;

const quoteKey = (quote: string) => quote.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * The warning signs to keep after a summary.
 * - A summary reason whose quote is not in the call text is dropped (#78; the
 *   in-call check's own rule).
 * - When the in-call verdict is higher than the summary's (#97), the stored
 *   verdict is the in-call one, so its reasons are kept and listed first,
 *   followed by genuine summary reasons that repeat no quote, at most 5 in all.
 * - Otherwise: the genuine summary reasons; if none remain and the call is
 *   still Be careful or Scam warning, the in-call reasons (#78).
 */
export function keptReasons(
  call: CallRecord,
  summaryReasons: CallReason[],
  inCallVerdict: Verdict,
  summaryVerdict: Verdict,
): CallReason[] {
  const verified = summaryReasons.filter((r) => isQuoteInText(r.quote, call.fullText));
  if (VERDICT_RANK[inCallVerdict] > VERDICT_RANK[summaryVerdict] && call.reasons.length) {
    const seen = new Set(call.reasons.map((r) => quoteKey(r.quote)));
    const extra = verified.filter((r) => {
      const key = quoteKey(r.quote);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return [...call.reasons, ...extra].slice(0, MAX_KEPT_REASONS);
  }
  if (verified.length || mergeVerdict(inCallVerdict, summaryVerdict) === "ok") return verified;
  return call.reasons;
}

/** Merge a successful summary into the call (packet §4.7 / slice 08). */
export async function applySummary(callId: string, summary: SummaryFields, inCallVerdict: Verdict): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (!existing) return;
  const base = normalizeCall(existing);
  const todoStates = Object.fromEntries(summary.todo.map((item) => [item, false]));
  const verdict = mergeVerdict(inCallVerdict, summary.verdict);
  store.put({
    ...base,
    title: summary.title,
    about: summary.about,
    verdict,
    reasons: keptReasons(base, summary.reasons, inCallVerdict, summary.verdict).map((r) =>
      r.quote && isQuoteInText(r.quote, base.fullText) ? r : { ...r, quote: "" },
    ),
    todoStates,
    summaryFailed: false,
  });
  await txDone(tx);
}

export async function markSummaryFailed(callId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) store.put({ ...normalizeCall(existing), summaryFailed: true });
  await txDone(tx);
}

export async function setCallTitle(callId: string, title: string): Promise<void> {
  const trimmed = title.trim();
  if (!trimmed) return;
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (!existing) return;
  store.put({ ...normalizeCall(existing), title: trimmed });
  await txDone(tx);
}

export async function setTodoChecked(callId: string, item: string, checked: boolean): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (!existing) return;
  const base = normalizeCall(existing);
  store.put({ ...base, todoStates: { ...base.todoStates, [item]: checked } });
  await txDone(tx);
}

export async function markHelperEmailed(callId: string, emailedAt: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (!existing) return;
  const base = normalizeCall(existing);
  store.put({ ...base, helperEmailedAt: emailedAt, helperEmailFailed: false });
  await txDone(tx);
}

export async function markHelperEmailFailed(callId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (!existing) return;
  const base = normalizeCall(existing);
  store.put({ ...base, helperEmailFailed: true });
  await txDone(tx);
}

// ---- helper ------------------------------------------------------------

export async function getHelper(): Promise<HelperRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(HELPER, "readonly");
  const helper = await requestResult(
    tx.objectStore(HELPER).get(SINGLE_KEY) as IDBRequest<HelperRecord | undefined>,
  );
  // Issue 479: a name saved while the form had no limit is cut on every screen.
  return helper && { ...helper, name: clampHelperName(helper.name ?? "") };
}

export async function setHelper(helper: HelperRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(HELPER, "readwrite");
  tx.objectStore(HELPER).put(helper, SINGLE_KEY);
  await txDone(tx);
}

/** Remove the helper (edit mode, when the person clears every field and saves). */
export async function clearHelper(): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(HELPER, "readwrite");
  tx.objectStore(HELPER).delete(SINGLE_KEY);
  await txDone(tx);
}

// ---- settings mirror ---------------------------------------------------

export async function getStoredSettings(): Promise<StoredSettings | undefined> {
  const db = await openDb();
  const tx = db.transaction(SETTINGS, "readonly");
  return requestResult(
    tx.objectStore(SETTINGS).get(SINGLE_KEY) as IDBRequest<StoredSettings | undefined>,
  );
}

export async function setStoredSettings(settings: StoredSettings): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(SETTINGS, "readwrite");
  tx.objectStore(SETTINGS).put(settings, SINGLE_KEY);
  await txDone(tx);
}

// ---- test bridge (development only) ------------------------------------
// Playwright runs against the dev server and needs the app's own storage
// functions to prove the round-trip and the interrupted save. This bridge is
// absent from production builds.

const testBridge = {
  getAllCalls,
  getCall,
  putCall,
  deleteCall,
  appendNote,
  appendFullText,
  setCallLength,
  setCallOutcome,
  setHungUp,
  applySummary,
  markSummaryFailed,
  setTodoChecked,
  setCallTitle,
  markHelperEmailed,
  markHelperEmailFailed,
  getHelper,
  setHelper,
  clearHelper,
  getStoredSettings,
  setStoredSettings,
};

if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __myCallHelperDb?: typeof testBridge }).__myCallHelperDb = testBridge;
}
