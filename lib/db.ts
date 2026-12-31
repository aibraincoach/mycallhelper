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
import { addReasons, everyReason, NO_SIGNS } from "./listening/warning-signs";
import { forgetEndingSave, hasEndingSave } from "./listening/finish-call";
import { canResumeCall } from "./listening/active-call";
import { lostCallWords } from "./calls/heard-nothing";
import { messages } from "./i18n";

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
  /** How many more warning signs there were than `reasons` keeps (designer, PR 484). */
  moreReasons?: number;
  /** Checkbox state for each "what to do next" item, keyed by item text. */
  todoStates: Record<string, boolean>;
  falseAlarm: boolean;
  /** True when the person ended with "I hung up" (slice 07 wave C). */
  hungUp: boolean;
  /** Set when the summary route failed after listening ended. */
  summaryFailed?: boolean;
  /** Stop was pressed, final transcription/check/save may still be incomplete. */
  endingPending?: number | false;
  endingHeardWords?: boolean;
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
  /**
   * Issue 328 PR (2): the person's side of the confirmation. The address an
   * answer belongs to, its status ticket, the last known state, and when the
   * address was last asked and last checked. Another address starts all of it
   * again. Old records without these fields keep working.
   */
  helperConsentEmail?: string;
  helperConsentTicket?: string;
  helperConsentState?: "waiting" | "yes" | "no";
  helperConsentAskedAt?: string;
  helperConsentCheckedAt?: string;
  /** When an invitation was actually sent (a 200 with an id or alreadySent). A sent invitation is sent once. */
  helperConsentInviteSentAt?: string;
  /** The last invite or status answer came from the switch being on. */
  helperConsentSwitchOn?: boolean;
  /** Last status attempt could not establish the current answer. Keep the last real answer for polling. */
  helperConsentStatusUnknown?: boolean;
};

/** The consent fields the phone's record keeps, point 9. */
export type HelperConsentFields = Pick<
  HelperRecord,
  | "helperConsentEmail"
  | "helperConsentTicket"
  | "helperConsentState"
  | "helperConsentAskedAt"
  | "helperConsentCheckedAt"
  | "helperConsentInviteSentAt"
  | "helperConsentSwitchOn"
  | "helperConsentStatusUnknown"
>;

const CONSENT_KEYS = [
  "helperConsentEmail",
  "helperConsentTicket",
  "helperConsentState",
  "helperConsentAskedAt",
  "helperConsentCheckedAt",
  "helperConsentInviteSentAt",
  "helperConsentSwitchOn",
  "helperConsentStatusUnknown",
] as const;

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
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      let blocked = false;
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
      request.onblocked = () => {
        blocked = true;
        reject(new Error("The database open is blocked."));
      };
      request.onsuccess = () => {
        // A blocked request cannot be canceled. If it later opens, close its
        // unused connection rather than keeping a second database open.
        if (blocked) request.result.close();
        else resolve(request.result);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not open the database."));
    });
    dbPromise = opening;
    void opening.catch(() => {
      if (dbPromise === opening) dbPromise = null;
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
  return (await Promise.all(calls.map(settleInterruptedEnding))).sort((a, b) => b.startTime.localeCompare(a.startTime));
}

export async function getCall(id: string): Promise<CallRecord | undefined> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readonly");
  const record = await requestResult(tx.objectStore(CALLS).get(id) as IDBRequest<CallRecord | undefined>);
  return record ? settleInterruptedEnding(record) : undefined;
}

/** An expired marker belongs to an interrupted ending, not a new check. */
async function settleInterruptedEnding(record: CallRecord): Promise<CallRecord> {
  const call = normalizeCall(record);
  const expired = (c: CallRecord) => !!c.endingPending &&
    Date.now() - c.endingPending >= 30_000 && !hasEndingSave(c.id);
  if (!expired(call)) return call;
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const current = await requestResult(store.get(call.id) as IDBRequest<CallRecord | undefined>);
  if (!current || !expired(current)) return current ? normalizeCall(current) : call;
  const settled = { ...normalizeCall(current), endingPending: false as const, summaryFailed: true,
    length: Math.max(0, Math.round((Number(current.endingPending) - Date.parse(current.startTime)) / 1000)) };
  store.put(settled);
  await txDone(tx);
  return settled;
}

export async function putCall(call: CallRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  tx.objectStore(CALLS).put(normalizeCall(call));
  await txDone(tx);
}

/** Both persisted boolean values mean a summary attempt ended. Older records
 * may only have the summary's about lines; a successful summary can have none.
 */
export function hasSummaryAttempt(call: Pick<CallRecord, "summaryFailed" | "about">): boolean {
  return typeof call.summaryFailed === "boolean" || call.about.length > 0;
}

/**
 * #80 Part B: a sample that never reached its summary (the tab was closed or
 * left mid-sample). The title is no guide: a sample is "Sample call" from the start.
 */
export function isUnfinishedSample(call: CallRecord): boolean {
  return call.demo === true && !hasSummaryAttempt(call);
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
  for (const call of doomed) forgetEndingSave(call.id);
  return doomed.map((c) => c.id);
}

const deletedCalls = new Set<string>();
export function wasCallDeleted(id: string): boolean { return deletedCalls.has(id); }

export async function deleteCall(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  tx.objectStore(CALLS).delete(id);
  await txDone(tx);
  deletedCalls.add(id);
  forgetEndingSave(id);
}

/** Issue 394: a call still going in another tab is left alone. */
export function callIsStillRunning(call: CallRecord, now: number): boolean {
  return !call.endingPending && !hasEndingSave(call.id) && call.hungUp !== true && call.length === 0 && canResumeCall(call, now);
}

/** Issue 394: delete every saved call that is not still running. Helper and settings stay. */
export async function deleteAllCalls(now = Date.now()): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const raw = await requestResult(store.getAll() as IDBRequest<CallRecord[]>);
  const deleted: string[] = [];
  for (const item of raw) {
    const call = normalizeCall(item);
    if (callIsStillRunning(call, now)) continue;
    store.delete(call.id);
    deleted.push(call.id);
  }
  await txDone(tx);
  for (const id of deleted) {
    deletedCalls.add(id);
    forgetEndingSave(id);
  }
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
  const record = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (!record) {
    await txDone(tx);
    throw new Error("Call record is missing.");
  }
  const existing = normalizeCall(record);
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
  const record = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (!record) {
    await txDone(tx);
    throw new Error("Call record is missing.");
  }
  const existing = normalizeCall(record);
  // An old-shape call has words but no segments yet: keep them as the first row.
  const prior: CallSegment[] = existing.segments ?? (existing.fullText.trim() ? [{ at: 0, text: existing.fullText.trim() }] : []);
  const at = Math.max(0, Math.round(atSeconds));
  store.put({
    ...existing,
    fullText: existing.fullText ? `${existing.fullText} ${piece}` : piece,
    segments: [...prior, { at, text: piece }],
    lastActiveAt: new Date().toISOString(),
  });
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
/** Persist the actual end at the press, before waiting for providers or storage. */
export async function beginEndingCall(callId: string, endedAt: number, hungUp: boolean, heardWords: boolean): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) store.put({ ...normalizeCall(existing), endingPending: endedAt, endingHeardWords: heardWords, hungUp });
  await txDone(tx);
}

export async function setCallLength(callId: string, lengthSeconds: number): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) store.put({ ...normalizeCall(existing), length: Math.max(0, Math.round(lengthSeconds)) });
  await txDone(tx);
}

export async function finishEndingCall(callId: string, lengthSeconds: number,
  outcome: Parameters<typeof setCallOutcome>[1]): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const done = txDone(tx);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([(async () => {
      const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
      if (existing) {
        const base = normalizeCall(existing);
        store.put(withMore({ ...base, ...outcome, length: Math.max(0, Math.round(lengthSeconds)),
          endingPending: false, endingHeardWords: !!base.endingHeardWords && !base.fullText.trim() && !base.notes.length }, outcome.moreReasons));
      }
      await done;
    })(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => { try { tx.abort(); } catch {} reject(new Error("Final call write timed out")); }, 3000);
    })]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    void done.catch(() => {});
  }
}

/** The call with this many more warning signs than its list holds; with none, the key isn't there, nor an old one. */
function withMore({ moreReasons: _old, ...call }: CallRecord, more: number | undefined): CallRecord {
  return more ? { ...call, moreReasons: more } : call;
}

/** Persist in-call verdict before navigating to summary (slice 07 wave C). */
export async function setCallOutcome(
  callId: string,
  outcome: { verdict: Verdict; reasons: CallReason[]; moreReasons?: number; falseAlarm: boolean; checked?: boolean; checkedUpTo?: number; summaryFailed?: boolean },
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
    store.put(withMore({ ...base, ...outcome }, outcome.moreReasons));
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

/** At most this many warning signs are kept when in-call and summary reasons are combined (#97). */
export const MAX_KEPT_REASONS = 5;

/**
 * The warning signs to keep after a summary.
 * - A summary reason whose quote is not in the call text is dropped (#78; the
 *   in-call check's own rule).
 * - Every reason heard during the call stays (#97, issue 477), then the summary's
 *   own that quote other words, at most 5: the reason STOP showed, checked facts, the others. `more` counts the rest.
 * - A call that is calm in the end has only the genuine summary reasons.
 */
export function reasonsAfterSummary(
  call: CallRecord,
  summaryReasons: CallReason[],
  inCallVerdict: Verdict,
  summaryVerdict: Verdict,
): { reasons: CallReason[]; more: number } {
  const verified = summaryReasons.filter((r) => isQuoteInText(r.quote, call.fullText));
  if (mergeVerdict(inCallVerdict, summaryVerdict) === "ok") return { reasons: verified, more: 0 };
  const { signs } = addReasons(NO_SIGNS, { reasons: [...call.reasons, ...verified], notes: [], highlight: null }, call.fullText);
  const all = everyReason(call.reasons, signs, inCallVerdict === "stop");
  return {
    reasons: all.slice(0, MAX_KEPT_REASONS),
    more: Math.max(0, all.length - MAX_KEPT_REASONS) + (call.moreReasons ?? 0),
  };
}

export const keptReasons = (...args: Parameters<typeof reasonsAfterSummary>): CallReason[] => reasonsAfterSummary(...args).reasons;

/** Merge a successful summary into the call (packet §4.7 / slice 08). */
export async function applySummary(callId: string, summary: SummaryFields, inCallVerdict: Verdict): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (!existing) return;
  const base = normalizeCall(existing);
  if (lostCallWords(base)) { await txDone(tx); return; }
  const todoStates = Object.fromEntries(summary.todo.map((item) => [item, false]));
  const verdict = mergeVerdict(inCallVerdict, summary.verdict);
  const kept = reasonsAfterSummary(base, summary.reasons, inCallVerdict, summary.verdict);
  const summed: CallRecord = {
    ...base,
    // Keep a person's name, including a renamed sample. Only that call's
    // own default sample title may be replaced by the generated one.
    title: base.title.trim() && (!base.demo || base.title !== messages(base.lang ?? "en").myCalls.sampleTitle) ? base.title : summary.title,
    about: summary.about,
    verdict,
    reasons: kept.reasons.map((r) =>
      r.quote && isQuoteInText(r.quote, base.fullText) ? r : { ...r, quote: "" },
    ),
    todoStates,
    summaryFailed: false,
    endingPending: false,
    endingHeardWords: false,
  };
  store.put(withMore(summed, kept.more));
  await txDone(tx);
}

export async function markSummaryFailed(callId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(CALLS, "readwrite");
  const store = tx.objectStore(CALLS);
  const existing = await requestResult(store.get(callId) as IDBRequest<CallRecord | undefined>);
  if (existing) store.put({ ...normalizeCall(existing), summaryFailed: true, endingPending: false });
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

/**
 * Issue 328 PR (2) round 2.1: write only the consent fields, in one readwrite
 * transaction that reads the record again. The write lands only if the record
 * still exists with the same address (and, for a status, the same ticket), so
 * an answer that arrives after a replacement or a clearing changes nothing.
 * The consent client never calls setHelper.
 */
export async function updateHelperConsent(
  match: { email: string; ticket?: string; checkedAt?: string },
  patch: Partial<HelperConsentFields>,
): Promise<boolean> {
  const db = await openDb();
  const tx = db.transaction(HELPER, "readwrite");
  const store = tx.objectStore(HELPER);
  const current = await requestResult(store.get(SINGLE_KEY) as IDBRequest<HelperRecord | undefined>);
  if (!current) return false;
  if (current.email.trim().toLowerCase() !== match.email.trim().toLowerCase()) return false;
  if ("ticket" in match && current.helperConsentTicket !== match.ticket) return false;
  if ("checkedAt" in match && current.helperConsentCheckedAt !== match.checkedAt) return false;
  if (patch.helperConsentCheckedAt && current.helperConsentCheckedAt &&
      current.helperConsentEmail?.trim().toLowerCase() === match.email.trim().toLowerCase() &&
      Date.parse(current.helperConsentCheckedAt) > Date.parse(patch.helperConsentCheckedAt)) return false;
  const next = { ...current };
  if (patch.helperConsentEmail && current.helperConsentEmail?.trim().toLowerCase() !== patch.helperConsentEmail.trim().toLowerCase()) {
    for (const key of CONSENT_KEYS) delete next[key];
  }
  store.put({ ...next, ...patch }, SINGLE_KEY);
  await txDone(tx);
  return true;
}

/**
 * Issue 328 PR (2) round 2.3: another address drops all consent fields first,
 * in the same transaction. Old records without these fields keep working.
 */
export async function clearHelperConsent(email: string): Promise<boolean> {
  const db = await openDb();
  const tx = db.transaction(HELPER, "readwrite");
  const store = tx.objectStore(HELPER);
  const current = await requestResult(store.get(SINGLE_KEY) as IDBRequest<HelperRecord | undefined>);
  if (!current || current.email.trim().toLowerCase() !== email.trim().toLowerCase()) return false;
  if (current.helperConsentEmail?.trim().toLowerCase() === email.trim().toLowerCase()) return false;
  // A helper saved before consent was enabled has nothing to clear.
  if (!CONSENT_KEYS.some((key) => key in current)) return true;
  const next = { ...current };
  for (const key of CONSENT_KEYS) delete next[key];
  store.put(next, SINGLE_KEY);
  await txDone(tx);
  return true;
}

/**
 * Issue 328 PR (2) round 2.4: saving with the same address (trimmed, any
 * case) keeps the consent fields, in the same transaction. A new address
 * carries none.
 */
export async function saveHelperPreservingConsent(helper: HelperRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(HELPER, "readwrite");
  const store = tx.objectStore(HELPER);
  let current: HelperRecord | undefined;
  try {
    current = await requestResult(store.get(SINGLE_KEY) as IDBRequest<HelperRecord | undefined>);
  } catch {
    // Issue 390: an unreadable saved person must not prevent replacing them.
    // The original transaction may have aborted, so use the ordinary write.
    const replacement = { ...helper };
    for (const key of CONSENT_KEYS) delete replacement[key];
    await setHelper(replacement);
    return;
  }
  if (current && current.email.trim().toLowerCase() === helper.email.trim().toLowerCase()) {
    const kept: Partial<HelperConsentFields> = {};
    for (const key of CONSENT_KEYS) {
      if (current[key] !== undefined) (kept as Record<string, unknown>)[key] = current[key];
    }
    store.put({ ...helper, ...kept }, SINGLE_KEY);
  } else {
    store.put(helper, SINGLE_KEY);
  }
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
  deleteAllCalls,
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
  clearHelperConsent,
  getStoredSettings,
  setStoredSettings,
};

if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") {
  (window as unknown as { __myCallHelperDb?: typeof testBridge }).__myCallHelperDb = testBridge;
}
