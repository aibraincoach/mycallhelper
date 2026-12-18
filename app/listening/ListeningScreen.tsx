"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { appendFullText, appendNote, deleteCall, deleteUnfinishedSamples, getCall, getHelper, putCall, setCallOutcome, type CallRecord } from "@/lib/db";
import { AudioSourceError, fixtureName, openFixture, openMicrophone, type AudioSource } from "@/lib/listening/audio-source";
import { heldDemoAudio, openDemoSampleCall } from "@/lib/listening/demo-audio";
import { isDemoSampleEntry } from "@/lib/listening/demo-flag";
import { HEARING_COPY, type Hearing } from "@/lib/listening/hearing";
import { startListening, type Listening } from "@/lib/listening/listen";
import { createCheckClient, type CheckClient } from "@/lib/listening/check-client";
import { endCall, newListeningWrites } from "@/lib/listening/end-call";
import { listeningBarStore } from "@/lib/listening/top-bar-store";
import { INITIAL_LEVEL_STATE, FALSE_ALARM_NOTE, callOutcome, type LevelState } from "@/lib/listening/level";
import { isScriptedSource, scriptedStream, startScriptedListening } from "@/lib/listening/scripted-listening";
import { canResumeCall } from "@/lib/listening/active-call";
import { useLiveFit } from "@/lib/listening/use-live-fit";
import { hasStartIntent, isReloadOfListening, spendStart } from "@/lib/listening/start-intent";
import { EMAIL_PATTERN } from "@/lib/helper";
import { sendHelperEmailForCall } from "@/lib/helper-email/send-from-call";
import { helperEmailLive, useHelperEmailLive } from "@/lib/helper-email/display";
import { AdvicePanel, type HelperLine, type ListeningProblem, type StopEmailUi } from "./AdvicePanel";
import type { HelperRecord } from "@/lib/db";
import { NotesPanel } from "./NotesPanel";
import "./listening-artboard.css";

// The listening screen (#20 hearing, #21 judging, #7/#16 showing; slice 07).
// Three zones per packet §0: the top bar (pill, "Stop listening" or nothing
// during STOP), the Advice panel (pinned status block; calm reference card)
// and the Notes. The page is exactly the screen's height and never scrolls;
// drop steps are applied live by useLiveFit until the pinned block fits.

const ACTIVE_CALL_KEY = "mch.activeCall"; // sessionStorage: resume after a reload
const WAKE_TIP_KEY = "mch.wakeLockTipShown"; // localStorage: show the tip once
const WAKE_TIP = "Tip: keep this screen awake so I can keep listening.";
const SAID_IT_KEY = (id: string) => `mch.saidIt.${id}`; // sessionStorage: #16 "I said it" for this call

function newCallRecord(): CallRecord {
  return {
    id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    startTime: new Date().toISOString(),
    lastActiveAt: new Date().toISOString(),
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

/** This tab's active call, if a reload may resume it. Reads only; creates and deletes nothing. */
async function activeCall(): Promise<{ existing: CallRecord | undefined; resumable: boolean } | null> {
  const activeId = sessionStorage.getItem(ACTIVE_CALL_KEY);
  if (!activeId) return null;
  const existing = (await getCall(activeId)) ?? undefined;
  // Issue 148: a call idle for a while is over; start a new one (the old one stays on My calls).
  return { existing, resumable: !!existing && !existing.demo && canResumeCall(existing, Date.now()) };
}

/** Issue 166: a reload during a live call may reopen the microphone without a new press. */
async function hasResumableCall(): Promise<boolean> {
  return (await activeCall())?.resumable === true;
}

/**
 * The call to append to: the active one after a reload, or a new one.
 * #81: a sample and a real call never mix. Only a real call resumes, and only
 * into a real call. A sample always starts a new sample record, and a sample
 * left unfinished is deleted when the next call starts (it is a made-up call).
 */
async function openCall(demo: boolean): Promise<CallRecord> {
  const active = await activeCall();
  if (active) {
    const { existing, resumable } = active;
    if (existing && !demo && resumable) return existing;
    sessionStorage.removeItem(ACTIVE_CALL_KEY);
    if (existing?.demo) await deleteCall(existing.id).catch(() => {});
  }
  const call = demo
    ? { ...newCallRecord(), demo: true, title: "Sample call" }
    : newCallRecord();
  await putCall(call);
  sessionStorage.setItem(ACTIVE_CALL_KEY, call.id);
  // #80: one unfinished sample at a time; earlier leftovers go, whatever their age.
  if (demo) await deleteUnfinishedSamples({ keepId: call.id }).catch(() => {});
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
  const [levelState, setLevelState] = useState<LevelState>(INITIAL_LEVEL_STATE);
  const [helper, setHelper] = useState<HelperLine>(null);
  const [stopEmailSending, setStopEmailSending] = useState(false);
  const emailLive = useHelperEmailLive();
  const [emailFields, setEmailFields] = useState<{ helperEmailedAt?: string; helperEmailFailed?: boolean }>({});
  const [saidIt, setSaidIt] = useState(false);
  const [saving, setSaving] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const levelRef = useRef<LevelState>(INITIAL_LEVEL_STATE);
  const notesWrittenRef = useRef(0);
  // Issue 146: the outcome last written to the call record (written as the level changes).
  const outcomeWrittenRef = useRef("");
  const scriptedRef = useRef(false);
  const helperRecordRef = useRef<HelperRecord | null>(null);
  const stopEmailStartedRef = useRef(false);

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
  // Issue 150: the transcription session itself is down (it raised c or d, or could not
  // start). Only a reconnect clears this; a check that recovers never does.
  const sessionProblemRef = useRef(false);
  const runningText = () => [textRef.current, partialRef.current].filter(Boolean).join(" ");

  // Start (or restart after c/d) the transcription session on the open source.
  const connect = useCallback(async () => {
    const source = sourceRef.current;
    const call = callRef.current;
    if (!source || !call) return;
    listeningRef.current?.close();
    listeningRef.current = null;
    try {
      const listenCallbacks = {
        onCompleted: (_id: string, piece: string) => {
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
        onPartial: (_id: string, live: string) => {
          partialRef.current = live.trim();
          setPartial(partialRef.current);
          // The in-progress turn is part of the running text the check sees.
          checkRef.current?.updateText(runningText(), false);
        },
        onHearing: setHearing,
        onProblem: (kind: "c" | "d") => {
          sessionProblemRef.current = true;
          problemSourceRef.current = "listen";
          setProblem(kind);
        },
      };
      listeningRef.current = scriptedRef.current
        ? await startScriptedListening(listenCallbacks)
        : await startListening(source.stream, listenCallbacks, { demoPlayback: call.demo === true });
      sessionProblemRef.current = false;
      setProblem(null);
    } catch {
      sessionProblemRef.current = true;
      problemSourceRef.current = "listen";
      setProblem(navigator.onLine ? "d" : "c");
    }
  }, []);

  const endListening = useCallback(
    async (hungUp: boolean) => {
      if (savingRef.current) return;
      savingRef.current = true;
      const call = callRef.current;
      setSaving(true);
      const bar = listeningBarStore.get();
      if (bar) listeningBarStore.set({ ...bar, saving: true });
      checkRef.current?.stop();
      if (call) {
        void writesRef.current.track(setCallOutcome(call.id, callOutcome(levelRef.current)));
      }
      if (!call) {
        listeningBarStore.set(null);
        router.push("/");
        return;
      }
      await endCall({
        hungUp,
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
    },
    [router],
  );

  const stopListeningRef = useRef<() => void>(() => {});
  const startRunRef = useRef(0);
  stopListeningRef.current = () => void endListening(false);

  // Open the audio source and the call, then connect.
  useEffect(() => {
    let cancelled = false;
    // Issue 166: the run that owns the start spends the press, whether it opens, fails
    // or is unmounted first. In development React mounts twice; the discarded first run
    // is followed at once by a new run, so it leaves the press to that run.
    const run = ++startRunRef.current;
    (async () => {
      let source: AudioSource;
      const demoSample = isDemoSampleEntry();
      const fixture = fixtureName(window.location.search); // development only
      scriptedRef.current = isScriptedSource(window.location.search); // development only
      // #80 Part B: the sample's audio is primed on /demo or in a press. With none
      // (a reload, a pasted link), go back to /demo to get it. Never the microphone.
      if (demoSample && !scriptedRef.current && !fixture && !heldDemoAudio()) {
        router.replace("/demo");
        return;
      }
      // Issue 166: the real microphone opens only after a press (a fresh one-shot token
      // from Start listening, Continue or Try again) or for a reload of a call that is
      // still live. A bookmark, a restored tab or Back goes to "One more step" instead.
      const realMicrophone = !scriptedRef.current && !demoSample && !fixture;
      if (realMicrophone && !hasStartIntent()) {
        // Without a press, only a real reload of a call still live resumes it.
        const live = isReloadOfListening() && (await hasResumableCall());
        if (cancelled) return;
        if (!live) {
          spendStart();
          router.replace("/allow-microphone");
          return;
        }
      }
      try {
        source = scriptedRef.current
          ? { stream: scriptedStream(), stop: () => {} }
          : demoSample
            ? await openDemoSampleCall()
            : fixture
              ? await openFixture(fixture)
              : await openMicrophone();
      } catch (error) {
        if (cancelled) return;
        if (realMicrophone) spendStart();
        const kind = error instanceof AudioSourceError ? error.kind : "b";
        router.replace(`/problem?kind=${kind}`);
        return;
      }
      if (cancelled) {
        source.stop();
        return;
      }
      // The press is spent: Back, Forward or a later visit to /listening needs a new one.
      if (realMicrophone) spendStart();
      sourceRef.current = source;
      const call = await openCall(demoSample);
      callRef.current = call;
      textRef.current = call.fullText;
      partialRef.current = "";
      setText(call.fullText);
      setSaidIt(sessionStorage.getItem(SAID_IT_KEY(call.id)) === "1");
      notesWrittenRef.current = call.notes.length;
      if (call.notes.length || call.verdict !== "ok") {
        // A reload mid-call keeps the notes on screen until the next check replaces them,
        // and (issue 146) the level the call had reached, with its warning signs. After a
        // false alarm the screen is calm again, and only words heard from now can raise it.
        const dismissed = call.falseAlarm;
        levelRef.current = {
          ...INITIAL_LEVEL_STATE,
          notes: call.notes,
          level: dismissed ? "ok" : call.verdict,
          highest: call.verdict,
          reasons: dismissed ? [] : call.reasons,
          reasonsAtDismiss: dismissed ? call.reasons : [],
          dismissedAt: dismissed ? call.fullText.length : null,
        };
        outcomeWrittenRef.current = JSON.stringify(callOutcome(levelRef.current));
        setLevelState(levelRef.current);
      }
      void getHelper()
        .then((h) => {
          helperRecordRef.current = h ?? null;
          setHelper(h && h.phone ? { name: h.name || "your helper", phone: h.phone } : null);
        })
        .catch(() => {});
      setEmailFields({
        helperEmailedAt: call.helperEmailedAt,
        helperEmailFailed: call.helperEmailFailed,
      });
      listeningBarStore.set({
        startedAt: Date.parse(call.startTime),
        onStop: () => stopListeningRef.current(),
        saving: false,
        sampleDemo: call.demo === true,
      });
      setReady(true);
      await connect();
    })();
    return () => {
      cancelled = true;
      setTimeout(() => {
        if (startRunRef.current === run) spendStart();
      }, 0);
      listeningRef.current?.close();
      listeningRef.current = null;
      sourceRef.current?.stop();
      sourceRef.current = null;
      listeningBarStore.set(null);
    };
  }, [connect, router]);

  // The in-call check (#21): created once the screen is ready, stopped on
  // unmount or when listening stops. The level state it keeps is what wave C
  // shows; wave B adds no UI for it.
  useEffect(() => {
    if (!ready) return;
    const client = createCheckClient(
      {
      onLevel: (next) => {
        levelRef.current = next;
        setLevelState(next);
        // Each new note is written through as it appears (appendNote).
        const call = callRef.current;
        if (call) {
          for (let i = notesWrittenRef.current; i < next.notes.length; i += 1) {
            void writesRef.current.track(appendNote(call.id, next.notes[i]));
          }
          notesWrittenRef.current = Math.max(notesWrittenRef.current, next.notes.length);
          // Issue 146: the level is saved as it changes, so a call cut off mid-way
          // (tab closed, browser killed) keeps the warning it reached.
          const outcome = callOutcome(next);
          const key = JSON.stringify(outcome);
          if (key !== outcomeWrittenRef.current) {
            outcomeWrittenRef.current = key;
            void writesRef.current.track(setCallOutcome(call.id, outcome));
          }
        }
      },
      onUnavailable: () => {
        // Both providers failed: §4.8 d, notes and timer kept (§4.8). Checking
        // carries on underneath; the next good check clears it.
        // Issue 150: a session problem already on screen keeps its source, so "Try
        // again" still reconnects and a later good check can't clear it.
        if (!sessionProblemRef.current) problemSourceRef.current = "check";
        setProblem((p) => p ?? "d");
      },
      onRecovered: () => {
        if (sessionProblemRef.current) return;
        if (problemSourceRef.current === "check") setProblem((p) => (p === "d" ? null : p));
      },
      },
      // Issue 103: after a reload into a long call, the saved notes stay on screen past the first cut.
      { restoredNotes: callRef.current?.notes ?? [], initialState: levelRef.current },
    );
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

  // STOP: "I hung up" in the panel is the one way out (packet §4.6).
  useEffect(() => {
    const bar = listeningBarStore.get();
    if (bar && !!bar.stopShowing !== (levelState.level === "stop")) {
      listeningBarStore.set({ ...bar, stopShowing: levelState.level === "stop" });
    }
  }, [levelState.level, ready]);

  useEffect(() => {
    if (!ready || levelState.level !== "stop" || stopEmailStartedRef.current || !helperEmailLive()) return;
    const call = callRef.current;
    const helperRecord = helperRecordRef.current;
    if (!call || call.demo || call.helperEmailedAt) return;
    if (!helperRecord?.email?.trim() || !EMAIL_PATTERN.test(helperRecord.email.trim())) return;
    stopEmailStartedRef.current = true;
    setStopEmailSending(true);
    void (async () => {
      // #73: the record still says "ok" mid-call; send what STOP is showing now.
      await sendHelperEmailForCall(call, helperRecord, "stop", {
        verdict: "stop",
        reasons: levelRef.current.reasons.map((r) => ({ quote: r.quote, why: r.why })),
      });
      const updated = await getCall(call.id);
      if (updated) {
        callRef.current = updated;
        setEmailFields({ helperEmailedAt: updated.helperEmailedAt, helperEmailFailed: updated.helperEmailFailed });
      }
      setStopEmailSending(false);
    })();
  }, [levelState.level, ready]);

  const onFalseAlarm = useCallback(() => {
    checkRef.current?.falseAlarm();
    const call = callRef.current;
    if (call) void writesRef.current.track(appendNote(call.id, FALSE_ALARM_NOTE));
  }, []);

  const onSaidIt = useCallback(() => {
    const call = callRef.current;
    if (call) sessionStorage.setItem(SAID_IT_KEY(call.id), "1");
    setSaidIt(true);
  }, []);

  const shown = [text, partial].filter(Boolean).join(" ");
  // PM 02:53Z: a dead microphone outranks the reminder. While the amber "I can't
  // hear the call" line shows, the reminder steps aside (and so never drops it).
  // Slice 31 (#91): in calm a problem takes the status slot (the reminder steps aside). During
  // Be careful or STOP it is not drawn: the warning keeps its place (designer ruling).
  const problemShowing = !!problem && levelState.level === "ok";
  const showReminder = levelState.level === "ok" && !saidIt && ready && hearing !== "quiet" && !problemShowing;
  const listeningProblem: ListeningProblem = problemShowing
    ? {
        kind: problem!,
        onTryAgain: () => {
          if (problemSourceRef.current === "check") {
            setProblem(null);
            checkRef.current?.resume();
          } else {
            void connect();
          }
        },
      }
    : null;
  const helperName = helperRecordRef.current?.name?.trim() || helper?.name || "your helper";
  const helperCanEmail =
    !!helperRecordRef.current?.email?.trim() && EMAIL_PATTERN.test(helperRecordRef.current.email.trim());
  let stopEmail: StopEmailUi = { phase: "hidden" };
  const activeCall = callRef.current;
  if (!emailLive) {
    // Slice 35: the email is off. Nothing is sent; with no phone number, one line says what to do.
    if (helperRecordRef.current?.name?.trim() && !helper?.phone && levelState.level === "stop" && activeCall?.demo !== true) {
      stopEmail = { phase: "call", helperName };
    }
  } else if (helperCanEmail && levelState.level === "stop" && activeCall?.demo !== true) {
    if (stopEmailSending) stopEmail = { phase: "sending", helperName };
    else if (emailFields.helperEmailedAt) {
      stopEmail = { phase: "sent", helperName, emailedAt: emailFields.helperEmailedAt };
    } else if (emailFields.helperEmailFailed) {
      stopEmail = { phase: "failed", helperName };
    } else if (stopEmailStartedRef.current) {
      stopEmail = { phase: "sending", helperName };
    }
  }
  const fitKey = [
    JSON.stringify(levelState.reasons),
    helper?.phone ?? "",
    showReminder,
    problem ?? "",
    problemShowing,
    wakeTip,
    hearing,
    stopEmail.phase,
    emailFields.helperEmailedAt ?? "",
    emailFields.helperEmailFailed ?? "",
    helperCanEmail,
  ].join("|");
  useLiveFit(rootRef, levelState.level, fitKey);

  return (
    <div
      className="listening"
      ref={rootRef}
      data-level={levelState.level}
      data-reminder={showReminder ? "on" : "off"}
      data-problem={problemShowing ? "on" : "off"}
      data-testid="listening"
    >
      <h1 className="visually-hidden">Listening to your call</h1>
      <p className="hearing-line" data-state={hearing} data-testid="hearing-line">
        <svg className="hearing-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4" />
        </svg>
        {HEARING_COPY[hearing]}
      </p>
      {wakeTip ? (
        <p className="wake-tip" data-testid="wake-tip">
          {WAKE_TIP}
        </p>
      ) : null}
      <div className="listening-body" data-listening-body>
        <AdvicePanel
          state={levelState}
          problem={listeningProblem}
          helper={helper}
          stopEmail={stopEmail}
          showReminder={showReminder}
          onSaidIt={onSaidIt}
          onHungUp={() => void endListening(true)}
          onFalseAlarm={onFalseAlarm}
          saving={saving}
        />
        <div className="notes-placeholder" data-testid="notes-saved-hint">
          Your notes are saved. Read them after the call.
        </div>
        <NotesPanel state={levelState} fullText={shown} />
      </div>
    </div>
  );
}
