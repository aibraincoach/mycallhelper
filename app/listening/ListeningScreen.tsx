"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { appendFullText, getCall, putCall, type CallRecord } from "@/lib/db";
import { AudioSourceError, fixtureName, openFixture, openMicrophone, type AudioSource } from "@/lib/listening/audio-source";
import { HEARING_COPY, type Hearing } from "@/lib/listening/hearing";
import { startListening, type Listening } from "@/lib/listening/listen";
import { createCheckClient, type CheckClient } from "@/lib/listening/check-client";
import { PROBLEMS } from "@/lib/listening/problems";
import { endCall, newListeningWrites } from "@/lib/listening/end-call";
import { listeningBarStore } from "@/lib/listening/top-bar-store";

// The listening screen, wave A (#20): minimal and honest. The real top bar
// (the listening pill and "Stop listening"), the hearing line from the real
// audio level, and the word-for-word text under "Everything that was said".
// No Advice panel yet, and no placeholder for one: wave C builds the screen
// to the mockups.

const ACTIVE_CALL_KEY = "mch.activeCall"; // sessionStorage: resume after a reload
const WAKE_TIP_KEY = "mch.wakeLockTipShown"; // localStorage: show the tip once
const WAKE_TIP = "Tip: keep this screen awake so I can keep listening.";

function newCallRecord(): CallRecord {
  return {
    id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    startTime: new Date().toISOString(),
    length: 0,
    title: "",
    about: [],
    notes: [],
    fullText: "",
    verdict: "ok",
    reasons: [],
    todoStates: {},
    falseAlarm: false,
    hungUp: false,
  };
}

/** The call to append to: the active one after a reload, or a new one. */
async function openCall(): Promise<CallRecord> {
  const activeId = sessionStorage.getItem(ACTIVE_CALL_KEY);
  if (activeId) {
    const existing = await getCall(activeId);
    if (existing) return existing;
  }
  const call = newCallRecord();
  await putCall(call);
  sessionStorage.setItem(ACTIVE_CALL_KEY, call.id);
  return call;
}

type WakeLockSentinelLike = { release(): Promise<void> };

export function ListeningScreen() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [partial, setPartial] = useState("");
  const [hearing, setHearing] = useState<Hearing>("hearing");
  const [problem, setProblem] = useState<"c" | "d" | null>(null);
  const [wakeTip, setWakeTip] = useState(false);
  const [ready, setReady] = useState(false);

  const callRef = useRef<CallRecord | null>(null);
  const sourceRef = useRef<AudioSource | null>(null);
  const listeningRef = useRef<Listening | null>(null);
  const savingRef = useRef(false);
  const writesRef = useRef(newListeningWrites());
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);
  // The in-call check (#21): running text refs + the check client.
  const textRef = useRef("");
  const partialRef = useRef("");
  const checkRef = useRef<CheckClient | null>(null);
  const problemSourceRef = useRef<"listen" | "check">("listen");
  const runningText = () => [textRef.current, partialRef.current].filter(Boolean).join(" ");

  // Start (or restart after c/d) the transcription session on the open source.
  const connect = useCallback(async () => {
    const source = sourceRef.current;
    const call = callRef.current;
    if (!source || !call) return;
    listeningRef.current?.close();
    listeningRef.current = null;
    try {
      listeningRef.current = await startListening(source.stream, {
        onCompleted: (_id, piece) => {
          const clean = piece.trim();
          if (!clean) return;
          textRef.current = textRef.current ? `${textRef.current} ${clean}` : clean;
          partialRef.current = "";
          setText(textRef.current);
          setPartial("");
          // Write-through per piece: a reload or crash loses at most this piece.
          void writesRef.current.track(appendFullText(call.id, clean));
          // A completed line goes to the check at once (option C).
          checkRef.current?.updateText(runningText(), true);
        },
        onPartial: (_id, live) => {
          partialRef.current = live.trim();
          setPartial(partialRef.current);
          // The in-progress turn is part of the running text the check sees.
          checkRef.current?.updateText(runningText(), false);
        },
        onHearing: setHearing,
        onProblem: (kind) => {
          problemSourceRef.current = "listen";
          setProblem(kind);
        },
      });
      setProblem(null);
    } catch {
      setProblem(navigator.onLine ? "d" : "c");
    }
  }, []);

  const stop = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    const call = callRef.current;
    const bar = listeningBarStore.get();
    if (bar) listeningBarStore.set({ ...bar, saving: true });
    if (!call) {
      listeningBarStore.set(null);
      router.push("/");
      return;
    }
    await endCall({
      hungUp: false,
      router,
      clearActiveSession: () => sessionStorage.removeItem(ACTIVE_CALL_KEY),
      listen: {
        callId: call.id,
        startedAt: Date.parse(call.startTime),
        finish: async () => {
          await listeningRef.current?.finish();
        },
        close: () => {
          listeningRef.current?.close();
          listeningRef.current = null;
        },
        stopSource: () => {
          sourceRef.current?.stop();
          sourceRef.current = null;
        },
        clearBar: () => listeningBarStore.set(null),
        pending: writesRef.current,
      },
    });
  }, [router]);

  // Open the audio source and the call, then connect.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let source: AudioSource;
      try {
        const fixture = fixtureName(window.location.search); // development only
        source = fixture ? await openFixture(fixture) : await openMicrophone();
      } catch (error) {
        const kind = error instanceof AudioSourceError ? error.kind : "b";
        router.replace(`/problem?kind=${kind}`);
        return;
      }
      if (cancelled) {
        source.stop();
        return;
      }
      sourceRef.current = source;
      const call = await openCall();
      callRef.current = call;
      textRef.current = call.fullText;
      partialRef.current = "";
      setText(call.fullText);
      listeningBarStore.set({ startedAt: Date.parse(call.startTime), onStop: () => void stop(), saving: false });
      setReady(true);
      await connect();
    })();
    return () => {
      cancelled = true;
      listeningRef.current?.close();
      listeningRef.current = null;
      sourceRef.current?.stop();
      sourceRef.current = null;
      listeningBarStore.set(null);
    };
  }, [connect, router, stop]);

  // The in-call check (#21): created once the screen is ready, stopped on
  // unmount or when listening stops. The level state it keeps is what wave C
  // shows; wave B adds no UI for it.
  useEffect(() => {
    if (!ready) return;
    const client = createCheckClient({
      onLevel: () => {},
      onUnavailable: () => {
        // Both providers failed: §4.8 d, notes and timer kept (§4.8). Checking
        // carries on underneath; the next good check clears it.
        problemSourceRef.current = "check";
        setProblem((p) => p ?? "d");
      },
      onRecovered: () => {
        if (problemSourceRef.current === "check") setProblem((p) => (p === "d" ? null : p));
      },
    });
    checkRef.current = client;
    if (textRef.current.trim()) client.updateText(runningText(), true);
    return () => {
      client.stop();
      checkRef.current = null;
    };
  }, [ready]);

  // Screen Wake Lock while listening (packet §4.4), re-acquired when the page
  // becomes visible again. Unsupported: show the tip once.
  useEffect(() => {
    if (!ready) return;
    const wakeLock = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } }).wakeLock;
    if (!wakeLock) {
      if (!localStorage.getItem(WAKE_TIP_KEY)) {
        localStorage.setItem(WAKE_TIP_KEY, "1");
        setWakeTip(true);
      }
      return;
    }
    const acquire = () => {
      wakeLock.request("screen").then((s) => (wakeRef.current = s)).catch(() => {});
    };
    acquire();
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void wakeRef.current?.release().catch(() => {});
      wakeRef.current = null;
    };
  }, [ready]);

  const shown = [text, partial].filter(Boolean).join(" ");

  return (
    <div className="listening" data-testid="listening">
      <p className="hearing-line" data-state={hearing} data-testid="hearing-line">
        {HEARING_COPY[hearing]}
      </p>
      {wakeTip ? (
        <p className="wake-tip" data-testid="wake-tip">
          {WAKE_TIP}
        </p>
      ) : null}
      {problem ? (
        <section className="problem" data-testid={`problem-${problem}`}>
          <h2>{PROBLEMS[problem].title}</h2>
          <p>{PROBLEMS[problem].text}</p>
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              if (problemSourceRef.current === "check") {
                setProblem(null);
                checkRef.current?.resume();
              } else {
                void connect();
              }
            }}
          >
            Try again
          </button>
        </section>
      ) : null}
      <h1>Everything that was said</h1>
      <p className="full-text" data-testid="full-text" aria-live="polite">
        {shown}
      </p>
    </div>
  );
}
