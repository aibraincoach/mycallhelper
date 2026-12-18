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
import { startTranscriptionSession, type TranscriptionSession } from "@/lib/transcription/session";
import { createHearingMonitor, type Hearing } from "./hearing";
import type { ProblemKind } from "./audio-source";

export const SECRET_ROUTE = "/mycallhelper/api/transcription/secret";

export type ListenCallbacks = {
  /** A finished piece of the word-for-word text (one committed turn). */
  onCompleted(itemId: string, text: string): void;
  /** The text of the turn still being spoken, as it streams in. */
  onPartial(itemId: string, text: string): void;
  onHearing(state: Hearing): void;
  /** §4.8 c or d while listening. */
  onProblem(kind: Extract<ProblemKind, "c" | "d">): void;
};

export type Listening = {
  /**
   * Commit what was said since the last commit, then wait (up to `waitMs`)
   * for every committed turn's text to arrive. Used by "Stop listening".
   */
  finish(waitMs?: number): Promise<void>;
  close(): void;
};

/**
 * Mint a client secret through our own route. Throws on any failure (§4.8 d).
 * Slice 49 (issue 14): the call's language goes in the body; the server passes it
 * to the transcription session as the language hint (French and Spanish only).
 */
export async function fetchClientSecret(lang: Lang = "en"): Promise<string> {
  const response = await sessionFetch(
    SECRET_ROUTE,
    lang === "en"
      ? { method: "POST" }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang }) },
  );
  if (!response.ok) throw new Error(`secret route: HTTP ${response.status}`);
  const data = (await response.json()) as { value?: unknown };
  if (typeof data.value !== "string" || !data.value) throw new Error("secret route: no secret");
  return data.value;
}

export async function startListening(
  stream: MediaStream,
  callbacks: ListenCallbacks,
  options: { maxSpeechMs?: number; demoPlayback?: boolean; lang?: Lang } = {},
): Promise<Listening> {
  const secret = await fetchClientSecret(options.lang);
  const hearing = createHearingMonitor(performance.now(), { pinHearing: options.demoPlayback === true });
  let lastHearing: Hearing = "hearing";
  const partial: Record<string, string> = {};
  const committed = new Set<string>();
  const completed = new Set<string>();
  let reported = false;

  const problem = (kind: "c" | "d") => {
    if (reported) return;
    reported = true;
    callbacks.onProblem(kind);
  };

  let session: TranscriptionSession;
  try {
    session = await startTranscriptionSession({
      secret,
      stream,
      policy: options.maxSpeechMs ? { maxSpeechMs: options.maxSpeechMs } : undefined,
      onLevel: (rms, now) => {
        const state = hearing.step(rms, now);
        if (state !== lastHearing) {
          lastHearing = state;
          callbacks.onHearing(state);
        }
      },
      onEvent: (event) => {
        const data = event.data as { type?: string; item_id?: string; delta?: string; transcript?: string } | undefined;
        if (event.from === "client") {
          if (event.type === "pc:failed" || event.type === "pc:disconnected") problem(navigator.onLine ? "d" : "c");
          return;
        }
        if (!data?.item_id) return;
        if (data.type === "conversation.item.input_audio_transcription.delta") {
          partial[data.item_id] = (partial[data.item_id] ?? "") + (data.delta ?? "");
          callbacks.onPartial(data.item_id, partial[data.item_id]);
        } else if (data.type === "input_audio_buffer.committed") {
          committed.add(data.item_id);
        } else if (data.type === "conversation.item.input_audio_transcription.completed" && !completed.has(data.item_id)) {
          completed.add(data.item_id);
          delete partial[data.item_id];
          callbacks.onCompleted(data.item_id, data.transcript ?? "");
        }
      },
    });
  } catch {
    throw new Error("transcription session failed to start");
  }

  const onOffline = () => problem("c");
  window.addEventListener("offline", onOffline);

  return {
    async finish(waitMs = 3000) {
      session.commit("stop");
      const deadline = performance.now() + waitMs;
      // Give the commit a moment to be acknowledged, then wait for its text.
      await new Promise((r) => setTimeout(r, 150));
      while (performance.now() < deadline) {
        const pending = [...committed].filter((id) => !completed.has(id));
        if (pending.length === 0) break;
        await new Promise((r) => setTimeout(r, 100));
      }
    },
    close() {
      window.removeEventListener("offline", onOffline);
      session.close();
    },
  };
}
