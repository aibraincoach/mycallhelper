// Listening, as a service the screen orchestrates (#20, wave A).
//
// Opens a transcription session for an audio source: mints a client secret
// through our own route (the API key never reaches the browser), starts the
// WebRTC session (lib/transcription/session.ts, which runs the commit policy),
// and reports completed text, live partial text, the hearing line and
// connection problems as plain callbacks. Nothing here records or stores
// audio: the stream goes only to the WebRTC connection.

import { sessionFetch } from "@/lib/session/client";
import type { Lang } from "@/lib/i18n";
import { EARLY_AUDIO_LOST, startTranscriptionSession, type TranscriptionSession } from "@/lib/transcription/session";
import { holdEarlyAudio, type EarlyAudio } from "./early-audio";
import { createHearingMonitor, type Hearing } from "./hearing";
import { cleanCompletedTranscript, collapseLeadingRepeat } from "./transcript-clean";
import type { ProblemKind } from "./audio-source";

/** Issue 415: microphones whose hold was lost once; the next start sends them directly. */
const noHold = new WeakSet<MediaStream>();

/** Issue 415: the holder may take at most this long from the microphone's arrival. */
export const HOLDER_WAIT_MS = 1_000;

/** Rejection for a start superseded while it was still opening (unmount, Go back, a newer attempt). */
function aborted(): Error {
  const error = new Error("startListening: superseded while opening");
  error.name = "AbortError";
  return error;
}

function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise<never>((_, reject) => {
    if (signal.aborted) reject(aborted());
    else signal.addEventListener("abort", () => reject(aborted()), { once: true });
  });
}

/**
 * Issue 415: hold what is said while the connection opens, unless the start is
 * superseded first. A hold that lands after its start was abandoned closes at once.
 */
async function startHold(stream: MediaStream, signal: AbortSignal | undefined): Promise<EarlyAudio | null> {
  const pending = holdEarlyAudio(stream, signal);
  if (!signal) return pending;
  // A hold that lands after its start was abandoned closes at once. Abort also
  // closes a hold that already resolved, including while the secret or the
  // session is still opening, so nothing held plays into the next attempt.
  const closeIfHeld = (held: EarlyAudio | null) => {
    if (signal.aborted) held?.close();
  };
  void pending.then(closeIfHeld);
  signal.addEventListener("abort", () => {
    void pending.then((held) => held?.close());
  }, { once: true });
  return Promise.race([pending, rejectOnAbort(signal)]);
}

export const SECRET_ROUTE = "/api/transcription/secret";

export type ListenCallbacks = {
  /** A finished piece of the word-for-word text (one committed turn). */
  onCompleted(itemId: string, text: string): void;
  /** The text of the turn still being spoken, as it streams in. */
  onPartial(itemId: string, text: string): void;
  onHearing(state: Hearing): void;
  /** §4.8 c or d while listening. */
  onProblem(kind: Extract<ProblemKind, "c" | "d">): void;
  /**
   * Issue 144: the connection came back after a c this session raised (the
   * transport is "connected" and the browser is online again). c clears by itself.
   */
  onRecovered?(): void;
  /**
   * Issue 144 (PM ruling 1, state f): the phone cut the microphone off, because
   * the screen locked or the person switched apps. The track ended, or it was
   * muted while the page was hidden and is still muted after the page came back.
   */
  onMicStopped?(): void;
  /** Slice 37 Part B: the session closed by itself (not a connection failure); shown as stopped. */
  onEnded?(): void;
};

/** Issue 144: how long a dropped connection may take to come back before c shows. */
export const CONNECTION_GRACE_MS = 3_000;
/** Issue 144: how long a mute from the background may take to lift after the page is back. */
export const MUTE_GRACE_MS = 3_000;
/** How long minting a client secret may take before the start fails with a problem and Try again. */
export const SECRET_TIMEOUT_MS = 15_000;

export type Listening = {
  /**
   * Commit what was said since the last commit, then wait (up to `waitMs`)
   * for every committed turn's text to arrive. Used by "Stop listening".
   */
  finish(waitMs?: number): Promise<void>;
  /**
   * Issue 144: the page is visible again. Resumes the session's audio (a phone
   * suspends it in the background) and checks the microphone is still live.
   */
  resume(): void;
  close(): void;
};

/**
 * Mint a client secret through our own route. Throws on any failure (§4.8 d).
 * Slice 49 (issue 14): the call's language goes in the body; the server passes it
 * to the transcription session as the language hint (French and Spanish only).
 */
export async function fetchClientSecret(lang: Lang = "en"): Promise<string> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("secret route: timed out"));
    }, SECRET_TIMEOUT_MS);
  });
  try {
    const response = await Promise.race([
      sessionFetch(
        SECRET_ROUTE,
        lang === "en"
          ? { method: "POST", signal: controller.signal }
          : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang }), signal: controller.signal },
      ),
      timeout,
    ]);
    if (!response.ok) throw new Error(`secret route: HTTP ${response.status}`);
    const data = (await response.json()) as { value?: unknown };
    if (typeof data.value !== "string" || !data.value) throw new Error("secret route: no secret");
    return data.value;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function startListening(
  stream: MediaStream,
  callbacks: ListenCallbacks,
  options: {
    maxSpeechMs?: number;
    demoPlayback?: boolean;
    /** Slice 49 (issue 14): the call's language for the speech-to-text hint. */
    lang?: Lang;
    /** Issue 197: what the screen shows now (a reconnect after Try again starts from it). */
    initialHearing?: Hearing;
    /**
     * Issue 415: a superseded start (unmount, Go back, hang-up, a newer attempt) aborts
     * here. The hold empties and nothing held plays into the next session.
     */
    signal?: AbortSignal;
  } = {},
): Promise<Listening> {
  // Hold what is said while the connection opens. The sample starts its own sound later instead.
  // The secret is asked at once, side by side with the holder. The holder has at most
  // one second from the microphone's arrival; a holder that is not ready then is closed
  // and the microphone is sent directly. A holder that gets ready after that is closed too.
  const arrivedAt = performance.now();
  const skipHold = options.demoPlayback === true || noHold.has(stream);
  const holdAbort = new AbortController();
  const abortHold = () => {
    if (!holdAbort.signal.aborted) holdAbort.abort();
  };
  if (options.signal) {
    if (options.signal.aborted) abortHold();
    else options.signal.addEventListener("abort", abortHold, { once: true });
  }
  let holdResult: EarlyAudio | null | undefined = skipHold ? null : undefined;
  const pendingHold = skipHold
    ? Promise.resolve(null)
    : startHold(stream, holdAbort.signal).then(
        (held) => {
          holdResult = held;
          return held;
        },
        () => {
          holdResult = null;
          return null;
        },
      );
  const cap = skipHold
    ? undefined
    : setTimeout(() => {
        if (holdResult === undefined) abortHold();
        else if (holdResult && !holdResult.started()) {
          abortHold();
          holdResult.close();
          holdResult = null;
        }
      }, HOLDER_WAIT_MS);
  let secret: string;
  try {
    secret = options.signal
      ? await Promise.race([fetchClientSecret(options.lang), rejectOnAbort(options.signal)])
      : await fetchClientSecret(options.lang);
  } catch (error) {
    if (cap) clearTimeout(cap);
    abortHold();
    void pendingHold.then((held) => held?.close());
    throw error;
  }
  if (cap) clearTimeout(cap);
  if (options.signal?.aborted) {
    abortHold();
    void pendingHold.then((held) => held?.close());
    throw aborted();
  }
  // The holder object is ready as soon as its stream exists; the worklet file
  // may still be loading. Do not wait out the rest of the second for it.
  let early: EarlyAudio | null = skipHold ? null : (holdResult !== undefined ? holdResult : await pendingHold);
  if (early && performance.now() - arrivedAt >= HOLDER_WAIT_MS && !early.started()) {
    // The second is already up and no sound reached the holder: close it and
    // send the microphone directly.
    abortHold();
    early.close();
    early = null;
  }
  if (early?.closed()) {
    // The holder failed before the secret arrived and closed itself. Drop it,
    // whatever the time, so the call starts exactly as on main: addTrack with
    // the microphone, no replaceTrack.
    early = null;
  }
  if (options.signal?.aborted) {
    abortHold();
    early?.close();
    throw aborted();
  }
  const hearing = createHearingMonitor(performance.now(), {
    pinHearing: options.demoPlayback === true,
    initial: options.initialHearing,
  });
  let lastHearing: Hearing = "hearing";
  const partial: Record<string, string> = {};
  const committed = new Set<string>();
  const completed = new Set<string>();
  // Commits this session sent, and how many the server has answered (committed or refused as empty).
  let commitsSent = 0;
  let commitsAcked = 0;
  // The last completed turn as shown, for removing a repeated word across a commit boundary.
  let lastCompleted = "";
  // Issue 144: the transport as a small state machine. A drop ("disconnected",
  // or the browser going offline) waits CONNECTION_GRACE_MS before c shows; if
  // the connection comes back first, nothing shows. A c that did show clears
  // by itself when the connection is back. "failed" is final for this session
  // (WebRTC does not come back from it): d at once, or c when the drop led to it.
  let transport: "ok" | "pending" | "problem" = "ok";
  let shown: "c" | "d" | null = null;
  let pc = "new";
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;

  const show = (kind: "c" | "d") => {
    clearTimeout(graceTimer);
    transport = "problem";
    if (shown) return;
    shown = kind;
    callbacks.onProblem(kind);
  };
  const dropped = () => {
    if (closed || transport !== "ok") return;
    transport = "pending";
    graceTimer = setTimeout(() => {
      if (transport === "pending") show("c");
    }, CONNECTION_GRACE_MS);
  };
  const maybeRecovered = () => {
    if (closed || pc !== "connected" || !navigator.onLine) return;
    if (transport === "pending") {
      clearTimeout(graceTimer);
      transport = "ok";
    } else if (transport === "problem" && shown === "c") {
      transport = "ok";
      shown = null;
      callbacks.onRecovered?.();
    }
  };
  const onPcState = (state: string) => {
    const wasDropped = transport !== "ok";
    pc = state;
    if (state === "connected") maybeRecovered();
    else if (state === "disconnected") dropped();
    else if (state === "failed") show(wasDropped || !navigator.onLine ? "c" : "d");
  };

  // Issue 144: the microphone. "ended" is final: f at once. A mute while the
  // page is hidden is the phone pausing the mic; f only if it is still muted
  // MUTE_GRACE_MS after the page is back. A mute while visible is left to the
  // hearing line (plan 4c).
  let micStopped = false;
  let mutedWhileHidden = false;
  let muteTimer: ReturnType<typeof setTimeout> | undefined;
  const micStop = () => {
    if (closed || micStopped) return;
    micStopped = true;
    clearTimeout(muteTimer);
    callbacks.onMicStopped?.();
  };
  const onMicEvent = (type: string) => {
    if (type === "track:ended") micStop();
    else if (type === "track:muted" && document.visibilityState === "hidden") mutedWhileHidden = true;
    else if (type === "track:unmuted") {
      mutedWhileHidden = false;
      clearTimeout(muteTimer);
    }
  };
  // The end listener is attached only once the session starts. A track that ended before that is already stopped.
  if (stream.getAudioTracks()[0]?.readyState === "ended") micStop();

  let session: TranscriptionSession;
  // Slice 37 Part B: one report per session when the session closes by itself (not by our close()).
  let reported = false;
  const starting = startTranscriptionSession({
    secret,
    stream,
    early,
    policy: options.maxSpeechMs ? { maxSpeechMs: options.maxSpeechMs } : undefined,
    // One report per session: a close that follows a failure (or the reverse) is not reported twice.
    onClosed: () => {
      if (reported) return;
      // A close that follows a connection drop or failure is part of that problem (shown as c/d
      // with Try again), not the session ending by itself.
      if (transport !== "ok" || pc === "failed" || pc === "disconnected") return;
      reported = true;
      callbacks.onEnded?.();
    },
    onLevel: (rms, now) => {
      const changed = hearing.change(rms, now);
      if (changed) callbacks.onHearing(changed);
    },
    onEvent: (event) => {
      const data = event.data as
        | { type?: string; item_id?: string; delta?: string; transcript?: string; error?: { code?: string } }
        | undefined;
      if (event.from === "client") {
        if (event.type === "commit-sent") commitsSent += 1;
        else if (event.type === EARLY_AUDIO_LOST) {
          noHold.add(stream);
          show("d");
        } else if (event.type.startsWith("pc:")) onPcState(event.type.slice(3));
        else if (event.type.startsWith("track:")) onMicEvent(event.type);
        return;
      }
      if (!data) return;
      if (data.type === "input_audio_buffer.committed") {
        commitsAcked += 1;
        if (data.item_id) committed.add(data.item_id);
        return;
      }
      if (data.type === "error" && data.error?.code === "input_audio_buffer_commit_empty") {
        // The server refused a commit with too little audio; it will never be acknowledged.
        if (commitsAcked < commitsSent) commitsAcked += 1;
        return;
      }
      if (!data.item_id) return;
      if (data.type === "conversation.item.input_audio_transcription.delta") {
        // A late delta for an item already completed must not bring its words back.
        if (completed.has(data.item_id)) return;
        partial[data.item_id] = (partial[data.item_id] ?? "") + (data.delta ?? "");
        callbacks.onPartial(data.item_id, partial[data.item_id]);
      } else if (data.type === "conversation.item.input_audio_transcription.completed" && !completed.has(data.item_id)) {
        completed.add(data.item_id);
        delete partial[data.item_id];
        const cleaned = collapseLeadingRepeat(
          lastCompleted,
          cleanCompletedTranscript(data.transcript ?? "", options.lang ?? "en"),
        );
        if (!cleaned) {
          // Only a hallucinated character (or a repeated boundary word): show nothing for it.
          callbacks.onPartial(data.item_id, "");
          return;
        }
        lastCompleted = cleaned;
        callbacks.onCompleted(data.item_id, cleaned);
      }
    },
  });
  try {
    session = options.signal
      ? await Promise.race([starting, rejectOnAbort(options.signal)])
      : await starting;
    if (options.signal?.aborted) {
      session.close();
      early?.close();
      throw aborted();
    }
  } catch (error) {
    if (options.signal?.aborted) {
      // The session may still open after the abort: close it when it lands.
      void starting.then((late) => late.close(), () => {});
      early?.close();
      throw aborted();
    }
    if ((error as Error)?.message === EARLY_AUDIO_LOST) noHold.add(stream);
    // Issue 415: a session that never started owns nothing; the hold empties here
    // so neither the held nor the flowing sound plays into the next attempt.
    early?.close();
    throw new Error("transcription session failed to start");
  }

  const onOffline = () => dropped();
  const onOnline = () => maybeRecovered();
  window.addEventListener("offline", onOffline);
  window.addEventListener("online", onOnline);
  if (!navigator.onLine) dropped();

  return {
    async finish(waitMs = 3000) {
      session.commit("stop");
      const deadline = performance.now() + waitMs;
      // Give the commit a moment to be acknowledged, then wait for its text.
      await new Promise((r) => setTimeout(r, 150));
      while (performance.now() < deadline) {
        const pending = [...committed].filter((id) => !completed.has(id));
        const awaitingAck = commitsSent > commitsAcked;
        if (pending.length === 0 && !awaitingAck) break;
        await new Promise((r) => setTimeout(r, 100));
      }
    },
    resume() {
      if (closed) return;
      session.resume();
      if (session.track.readyState === "ended") micStop();
      else if (mutedWhileHidden && session.track.muted) {
        clearTimeout(muteTimer);
        muteTimer = setTimeout(() => {
          if (session.track.muted) micStop();
        }, MUTE_GRACE_MS);
      }
      mutedWhileHidden = false;
    },
    close() {
      closed = true;
      clearTimeout(graceTimer);
      clearTimeout(muteTimer);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      session.close();
    },
  };
}
