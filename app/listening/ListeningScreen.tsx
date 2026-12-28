"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { appendFullText, appendNote, callSegments, deleteCall, deleteUnfinishedSamples, getCall, getHelper, putCall, setCallOutcome, type CallRecord, type CallSegment } from "@/lib/db";
import { heardNothing } from "@/lib/calls/heard-nothing";
import { AudioSourceError, fixtureName, openFixture, openMicrophone, type AudioSource } from "@/lib/listening/audio-source";
import { heldDemoAudio, openDemoSampleCall } from "@/lib/listening/demo-audio";
import { clearSampleReturn, sampleEnded } from "@/lib/listening/sample-return";
import { isDemoSampleEntry } from "@/lib/listening/demo-flag";
import type { Hearing } from "@/lib/listening/hearing";
import { startListening, type Listening } from "@/lib/listening/listen";
import { preloadEarlyAudioWorklet } from "@/lib/listening/early-audio";
import { CHECK_TIMEOUT_MS, createCheckClient, type CheckClient } from "@/lib/listening/check-client";
import { PROBLEMS, type ListeningProblemKind } from "@/lib/listening/problems";
import { endCall, newListeningWrites, summaryUrl } from "@/lib/listening/end-call";
import { formatElapsed, listeningBarStore } from "@/lib/listening/top-bar-store";
import { INITIAL_LEVEL_STATE, callOutcome, cardReason, shownNotes, type LevelState } from "@/lib/listening/level";
import { addReasons, type Signs } from "@/lib/listening/warning-signs";
import { isScriptedSource, scriptedStream, startScriptedListening } from "@/lib/listening/scripted-listening";
import { canResumeCall } from "@/lib/listening/active-call";
import { useLiveFit } from "@/lib/listening/use-live-fit";
import { useTallestReason, useWarningRoom } from "@/lib/listening/use-warning-room";
import { fitActions } from "@/lib/listening/fit-actions";
import { splitFirstName } from "@/lib/listening/first-name";
import { hasStartIntent, isReloadOfListening, spendStart } from "@/lib/listening/start-intent";
import { useSessionLimit } from "@/lib/listening/use-session-limit";
import type { SessionEnd } from "@/lib/listening/session-limit";
import { EMAIL_PATTERN } from "@/lib/helper";
import { sendHelperEmailForCallDetailed } from "@/lib/helper-email/send-from-call";
import { noteConsentAnswer } from "@/lib/helper-email/consent-client";
import { helperEmailLive, useHelperEmailLive } from "@/lib/helper-email/display";
import { AdvicePanel, type AfterCallUi, type HelperLine, type ListeningProblem, type StopEmailUi } from "./AdvicePanel";
import type { HelperRecord } from "@/lib/db";
import { NotesPanel } from "./NotesPanel";
import type { TranscriptSegment } from "@/components/TranscriptRows";
import { LiveWords } from "./LiveWords";
import { localeOf, messages, type Lang } from "@/lib/i18n";
import { dayHeading } from "@/lib/calls/group-by-day";
import { formatClockTime } from "@/lib/time/clock";
import { resolveClientLang } from "@/lib/i18n/client";
import { useT } from "@/lib/i18n/react";
import { CardBelow, MoreBelow } from "@/components/MoreBelow";
import { NotHearingMark } from "@/components/TopBar";
import { useBarFit } from "@/components/useBarFit";
import "./listening-artboard.css";

// The listening screen (#20 hearing, #21 judging, #7/#16 showing; slice 07).
// Three zones per packet §0: the top bar (pill, "Stop listening" or nothing
// during STOP), the Advice panel (pinned status block; calm reference card)
// and the Notes. The page is exactly the screen's height and never scrolls;
// drop steps are applied live by useLiveFit until the pinned block fits.

const ACTIVE_CALL_KEY = "mch.activeCall"; // sessionStorage: resume after a reload
const SAMPLE_TAIL_MS = 800;
const SAMPLE_FINISH_WAIT_MS = 10_000;
const WAKE_TIP_KEY = "mch.wakeLockTipShown"; // localStorage: show the tip once
const SIGNS_KEY = (id: string) => `mch.signs.${id}`; // sessionStorage: every reason of the warning on screen (issue 477)
const SAID_IT_KEY = (id: string) => `mch.saidIt.${id}`; // sessionStorage: #16 "I said it" for this call
/**
 * Slice 47: a "Try again" that has heard nothing back by now has failed. Just past the check's
 * own abort (CHECK_TIMEOUT_MS), and past the session's 15 s data-channel limit plus its two
 * requests, so neither path can leave the button busy for ever.
 */
const CHECK_RETRY_LIMIT_MS = CHECK_TIMEOUT_MS + 2_000;
const CONNECT_RETRY_LIMIT_MS = 25_000;
/** Designer connecting state (4:02Z): the slow hint after 8 s, the failed card after 15 s. */
const CONNECT_SLOW_MS = 8_000;
const CONNECT_FAIL_MS = 15_000;
/** The connected cross-fade (bars turn green and fade into the live screen); none under reduced motion. */
const CONNECT_FADE_MS = 240;
/** Issue 379 (designer, 2026-12-26): with no check answered 20 seconds after the first words, the bar says "Not checking". */
const CHECK_WAIT_MS = 20_000;

type ConnectPhase = "connecting" | "connected" | "failed";

/** The five live bars: grey while connecting ("not yet"), green once hearing. */
function ConnectBars({ className, testId }: { className?: string; testId?: string }) {
  return (
    <svg className={className} width="56" height="48" viewBox="0 0 28 24" aria-hidden="true" focusable="false" data-testid={testId}>
      <rect x="1" y="9" width="3" height="6" rx="1.5" fill="currentColor" />
      <rect x="6" y="6" width="3" height="12" rx="1.5" fill="currentColor" />
      <rect x="11" y="2" width="3" height="20" rx="1.5" fill="currentColor" />
      <rect x="16" y="6" width="3" height="12" rx="1.5" fill="currentColor" />
      <rect x="21" y="9" width="3" height="6" rx="1.5" fill="currentColor" />
    </svg>
  );
}

function newCallRecord(lang: Lang = "en"): CallRecord {
  return {
    // Slice 49 (issue 14): the call's language, fixed when listening starts (the email uses it).
    lang,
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

/** What the notes under a warning say, to know when they change (issue 477: reasons can be added there). */
const noteLines = (state: LevelState) => JSON.stringify([shownNotes(state).map((n) => [n.text, n.careful]), state.reasons]);

/** Issue 477: after a reload, the reasons as they were on screen; from the saved call if this tab has none. */
function restoredSigns(call: CallRecord): Signs & { uncounted?: number } {
  try {
    const kept = JSON.parse(sessionStorage.getItem(SIGNS_KEY(call.id)) ?? "null") as Signs | null;
    if (kept?.signs.length) return { ...kept, uncounted: 0 };
  } catch {
    /* an unreadable entry: from the saved call */
  }
  return addReasons({ signs: [], onCard: null }, { reasons: call.reasons, notes: call.notes, highlight: null }, call.fullText);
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
  const lang = resolveClientLang();
  const call = demo
    ? { ...newCallRecord(lang), demo: true, title: messages(lang).myCalls.sampleTitle }
    : newCallRecord(lang);
  await putCall(call);
  sessionStorage.setItem(ACTIVE_CALL_KEY, call.id);
  // #80: one unfinished sample at a time; earlier leftovers go, whatever their age.
  if (demo) await deleteUnfinishedSamples({ keepId: call.id }).catch(() => {});
  return call;
}

type WakeLockSentinelLike = { release(): Promise<void> };

/** The listening source: the microphone, or in development a fixture or the scripted source. */
async function openSource(
  scripted: boolean,
  demoSample: boolean,
  fixture: string | null,
  signal?: AbortSignal,
): Promise<AudioSource> {
  if (scripted) {
    if (demoSample) {
      return {
        stream: scriptedStream(),
        stop: () => {},
        ended: new Promise<void>((resolve) => {
          (window as unknown as { __myCallHelperSampleEnded?: () => void }).__myCallHelperSampleEnded = resolve;
        }),
      };
    }
    return { stream: scriptedStream(), stop: () => {} };
  }
  if (demoSample) return openDemoSampleCall({ signal });
  if (fixture) return openFixture(fixture);
  return openMicrophone();
}

/** V4 call screen (issue 318): the bottom-bar timer is plain text ("0:06"), not a pill. */
function V4Timer() {
  const listening = useSyncExternalStore(listeningBarStore.subscribe, listeningBarStore.get, () => null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!listening) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [listening]);
  if (!listening) return null;
  const elapsed = listening.stopped === true ? (listening.stoppedElapsedMs ?? 0) : now - listening.startedAt;
  return (
    <span className="listen-timer" data-testid="listening-timer">
      {formatElapsed(elapsed)}
    </span>
  );
}

export function ListeningScreen() {
  const t = useT();
  const words = t.listening;
  const tRef = useRef(t);
  const router = useRouter();
  const [partial, setPartial] = useState("");
  // Issue 281: the completed turns with their seconds from the call start.
  const [segments, setSegments] = useState<CallSegment[]>([]);
  const segmentsRef = useRef<CallSegment[]>([]);
  const [hearing, setHearing] = useState<Hearing>("hearing");
  // Issue 197: the hearing state on screen, so a reconnect's new monitor starts from it.
  const hearingRef = useRef<Hearing>("hearing");
  const [problem, setProblem] = useState<"c" | "d" | null>(null);
  // Slice 47: "Try again" is running (the button is busy; the problem stays until it works).
  const [retrying, setRetrying] = useState(false);
  // Slice 48 part 2 (designer review of PR 216): f's Try again failed; the card says so until the next press.
  const [retryFailed, setRetryFailed] = useState(false);
  // Slice 47: the bar's hidden status line (a problem during Be careful or STOP; a failed retry).
  const [announcement, setAnnouncement] = useState("");
  const [wakeTip, setWakeTip] = useState(false);
  // Issue 144 (PM ruling 1): the phone cut the microphone off (state f). It outranks c and d:
  // f's Try again opens a new microphone and a new session, which mends those too.
  const [micStopped, setMicStopped] = useState(false);
  // Issue 435: the session itself is down (sessionProblemRef, for drawing).
  const [sessionDown, setSessionDown] = useState(false);
  const [ready, setReady] = useState(false);
  // Issue 190: nothing of the listening screen shows until the start is allowed (a press,
  // a reload of a live call, the sample or a fixture) and (issue 197) the audio source has
  // opened. A cold open goes to "One more step", and a slow or failing microphone to its
  // problem page, without ever showing "I can hear the call".
  const [cleared, setCleared] = useState(false);
  const [levelState, setLevelState] = useState<LevelState>(INITIAL_LEVEL_STATE);
  const [helper, setHelper] = useState<HelperLine>(null);
  const [stopEmailSending, setStopEmailSending] = useState(false);
  const emailLive = useHelperEmailLive();
  const [emailFields, setEmailFields] = useState<{
    helperEmailedAt?: string;
    helperEmailFailed?: boolean;
    /** Issue 328 PR (2): the server refused the send because the helper said no. */
    helperEmailNotConfirmed?: boolean;
  }>({});
  const [saidIt, setSaidIt] = useState(false);
  // The calm card that takes the reminder's place on "I said it" is not announced.
  const [justSaid, setJustSaid] = useState(false);
  const [isDemo, setIsDemo] = useState(false);
  // Designer connecting state (4:02Z). "connected" at first so the scripted source and the
  // sample call (which resolve at once) never flash it; a real call sets "connecting" as soon
  // as the source and call are open. "failed" after 15 s or an error until it really connects.
  const [connectPhase, setConnectPhase] = useState<ConnectPhase>("connected");
  const connectPhaseRef = useRef<ConnectPhase>("connected");
  connectPhaseRef.current = connectPhase;
  const everConnectedRef = useRef(false);
  const [connectSlow, setConnectSlow] = useState(false);
  const [connectRetrying, setConnectRetrying] = useState(false);
  const connectRetryingRef = useRef(false);
  const [justConnected, setJustConnected] = useState(false);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const retryButtonRef = useRef<HTMLButtonElement | null>(null);
  const retryWasBusyRef = useRef(false);
  const connectRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const justConnectedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  // V4-5: after I hung up or Stop the screen shows the after-call card and countdown.
  const [afterCall, setAfterCall] = useState<(AfterCallUi & { url: string }) | null>(null);
  /** Issue 380: last check after hang-up said STOP; show the STOP card, not the after-call card. */
  const [afterStop, setAfterStop] = useState(false);
  const callEnded = !!afterCall || afterStop;

  // Both the waiting card and a last-word STOP are after-call screens.
  useLayoutEffect(() => {
    if (!callEnded) return;
    const before = document.title;
    const title = `${t.listening.v4.after.realTitle} · ${t.meta.title}`;
    document.title = title;
    return () => {
      if (document.title === title) document.title = before;
    };
  }, [callEnded, t.listening.v4.after.realTitle, t.meta.title]);
  // Designer on PR 529: after a failed connect the browser tab says the same words as the bar.
  // Try again puts the usual listening title back until the next failure.
  useLayoutEffect(() => {
    if (callEnded || connectPhase !== "failed" || connectRetrying) return;
    const before = document.title;
    const title = t.listening.v4.notListening;
    document.title = title;
    return () => {
      if (document.title === title) document.title = before;
    };
  }, [callEnded, connectPhase, connectRetrying, t.listening.v4.notListening]);
  const hungUpAtEndRef = useRef(false);
  const saveDoneRef = useRef<Promise<void> | null>(null);
  // Double-tap guard (N11): a second tap of a double tap on I hung up lands where Stay here
  // appears; Stay here ignores taps for 600ms after the after-call card shows.
  const afterShownAtRef = useRef(0);
  // Slice 37 Part B: the open session's start (null while none is open), why listening stopped
  // itself, and "Start again" in progress.
  const [sessionStart, setSessionStart] = useState<number | null>(null);
  const [stopped, setStopped] = useState<SessionEnd | null>(null);
  /** The floating bottom bar (waveform + Stop) on screens tall enough for it; short
      screens keep Stop in the top bar so problem cards and notes never lose their room. */
  const [bottomBar, setBottomBar] = useState(false);
  useEffect(() => {
    const update = () => setBottomBar(window.innerHeight >= 701);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const [restarting, setRestarting] = useState(false);
  const restartingRef = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const levelRef = useRef<LevelState>(INITIAL_LEVEL_STATE);
  // Issue 379 (designer, 2026-12-26): the bottom bar says "Checking…" until a check has
  // answered in this session, then "Not checking" 20 seconds after the first words.
  const [checkAnswered, setCheckAnswered] = useState(false);
  const checkAnsweredRef = useRef(false);
  const [wordsHeard, setWordsHeard] = useState(false);
  const wordsHeardRef = useRef(false);
  const [checkWaitOver, setCheckWaitOver] = useState(false);
  const checkWaitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notesWrittenRef = useRef(0);
  /** Issue 242: seconds from the call start for each note, aligned with its index. */
  const noteTimesRef = useRef<number[]>([]);
  // Issue 146: the outcome last written to the call record (written as the level changes).
  const outcomeWrittenRef = useRef("");
  // V4-3 (issue 318): one change at a time, at least 3 s apart. A warning goes before the
  // line that came with it; the newest line follows 3 s later.
  const shownRef = useRef<LevelState>(INITIAL_LEVEL_STATE);
  // At most one pending warning and one pending notes state (coalesced): the display never
  // lags the live call by more than about 3 s. STOP bypasses the queue and shows at once.
  const pendingRef = useRef<{ warning: LevelState | null; notes: LevelState | null }>({ warning: null, notes: null });
  const lastChangeAtRef = useRef(0);
  const queueTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scriptedRef = useRef(false);
  const helperRecordRef = useRef<HelperRecord | null>(null);
  const [personSet, setPersonSet] = useState(false);
  const stopEmailStartedRef = useRef(false);

  const callRef = useRef<CallRecord | null>(null);
  const sourceRef = useRef<AudioSource | null>(null);
  const listeningRef = useRef<Listening | null>(null);
  const savingRef = useRef(false);
  // Issue 397: the sample recording ended. Take the last words, then close the session.
  // The screen stays as it is; the person still ends the sample with I hung up or Stop.
  const sampleEndedRef = useRef<(source: AudioSource) => Promise<void>>(async () => {});
  sampleEndedRef.current = async (source) => {
    const mine = () => sourceRef.current === source && !savingRef.current;
    if (!mine()) return;
    // A session that already reported a problem has no last words to wait for.
    // Close it now so Try again can open a new sample instead of connecting to silence.
    const closeDead = () => {
      connectAbortRef.current?.abort();
      const dead = listeningRef.current;
      if (dead) {
        listeningRef.current = null;
        dead.close();
      }
      source.stop();
      sourceRef.current = null;
      setSessionStart(null);
    };
    if (sessionProblemRef.current) {
      closeDead();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, SAMPLE_TAIL_MS));
    if (!mine()) return;
    if (sessionProblemRef.current) {
      closeDead();
      return;
    }
    const listening = listeningRef.current;
    if (listening) {
      let closed = false;
      try {
        await listening.finish(SAMPLE_FINISH_WAIT_MS);
      } catch {
        // The last words did not all arrive. Close anyway: an open session is the fault.
      } finally {
        if (!mine() || listeningRef.current !== listening) {
          closed = false;
        } else {
          listeningRef.current = null;
          listening.close();
          closed = true;
        }
      }
      if (!closed) return;
    } else {
      connectRunRef.current += 1;
      connectAbortRef.current?.abort();
      if (!everConnectedRef.current) {
        connectPhaseRef.current = "failed";
        setConnectPhase("failed");
      }
    }
    source.stop();
    sourceRef.current = null;
    setSessionStart(null);
  };
  const adoptSource = (source: AudioSource) => {
    sourceRef.current = source;
    void source.ended?.then(() => sampleEndedRef.current(source)).catch(() => {});
  };
  const writesRef = useRef(newListeningWrites());
  const [noteSaveFailed, setNoteSaveFailed] = useState(false);
  const noteSaved = useCallback((saved: boolean) => setNoteSaveFailed(!saved), []);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);
  // The in-call check (#21): running text refs + the check client.
  const textRef = useRef("");
  const partialRef = useRef("");
  const checkRef = useRef<CheckClient | null>(null);
  const problemSourceRef = useRef<"listen" | "check">("listen");
  // Issue 150: the transcription session itself is down (it raised c or d, or could not
  // start). Only a reconnect clears this; a check that recovers never does.
  const sessionProblemRef = useRef(false);
  const problemRef = useRef<"c" | "d" | null>(null);
  problemRef.current = problem;
  // Slice 48: the problem on screen (card at calm, pill otherwise): f while the microphone is
  // stopped, else the session's or the check's c or d.
  const shownProblem: ListeningProblemKind | null = micStopped ? "f" : problem;
  // Issue 435: the one answer to "is the app hearing the call?". When only the advice fails
  // (a d from the check) the words still come in, so that is not in here.
  const notHearing = connectPhase === "connected" && !afterCall && !afterStop && (micStopped || sessionDown || !!stopped);
  // Issue 382 (designer, 2026-12-26): a reload during Be careful or STOP shows the same warning
  // at once, before reconnecting; the pill says "Not listening" while it reconnects.
  const restoredWarning = connectPhase !== "connected" && levelState.level !== "ok";
  const shownProblemRef = useRef<ListeningProblemKind | null>(null);
  shownProblemRef.current = shownProblem;
  const retryingRef = useRef(false);
  // Slice 48: what the running Try again retries. Only its own answer ends it.
  const retryKindRef = useRef<"check" | "listen" | "mic">("listen");
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const announceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Slice 47: say the problem's title (again) through the bar's status line. Emptied first, so
  // the same words are announced again; nothing is said if the problem has cleared meanwhile.
  const reannounce = useCallback(() => {
    if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
    setAnnouncement("");
    announceTimerRef.current = setTimeout(() => {
      announceTimerRef.current = null;
      const kind = shownProblemRef.current;
      if (kind) setAnnouncement(PROBLEMS[kind].title);
    }, 150);
  }, []);
  // Slice 47 (review 52 F1/F2): the retry has an answer. Success has already cleared the
  // problem; a failure leaves it up, re-enables the button and says the title again.
  const endRetry = useCallback(
    (failed: boolean) => {
      if (!retryingRef.current) return;
      retryingRef.current = false;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
      setRetrying(false);
      if (failed) {
        if (retryKindRef.current === "mic") setRetryFailed(true);
        reannounce();
      } else if (retryKindRef.current === "mic") {
        setRetryFailed(false);
      }
    },
    [reannounce],
  );
  const restartMicrophoneRef = useRef<() => Promise<"ok" | "failed" | "superseded">>(async () => "superseded");
  const runningText = () => [textRef.current, partialRef.current].filter(Boolean).join(" ");
  // Issue 379: start the 20-second "no check answered" clock at the first words heard.
  const armCheckWait = useCallback(() => {
    if (wordsHeardRef.current) return;
    wordsHeardRef.current = true;
    setWordsHeard(true);
    if (checkWaitTimerRef.current) clearTimeout(checkWaitTimerRef.current);
    checkWaitTimerRef.current = setTimeout(() => {
      checkWaitTimerRef.current = null;
      if (!checkAnsweredRef.current) setCheckWaitOver(true);
    }, CHECK_WAIT_MS);
  }, []);
  // Issue 195: each connect() is one attempt. A newer attempt, hanging up or leaving the
  // screen supersedes it; a superseded attempt closes what it opened and sets nothing.
  const connectRunRef = useRef(0);
  // Issue 415: the in-flight attempt's controller. Aborting it empties the microphone
  // hold of a start superseded while still opening, so nothing held plays on.
  const connectAbortRef = useRef<AbortController | null>(null);

  // Start (or restart after c/d) the transcription session on the open source.
  const connect = useCallback(async (): Promise<boolean> => {
    const run = ++connectRunRef.current;
    connectAbortRef.current?.abort();
    const controller = new AbortController();
    connectAbortRef.current = controller;
    const current = () => run === connectRunRef.current;
    const source = sourceRef.current;
    const call = callRef.current;
    if (!source || !call) return false;
    // Issue 379: a new connection starts with no check answered in this session yet.
    if (checkWaitTimerRef.current) clearTimeout(checkWaitTimerRef.current);
    checkWaitTimerRef.current = null;
    checkAnsweredRef.current = false;
    setCheckAnswered(false);
    wordsHeardRef.current = false;
    setWordsHeard(false);
    setCheckWaitOver(false);
    listeningRef.current?.close();
    listeningRef.current = null;
    try {
      // These belong to this attempt: a session closed late can't write notes or set a problem.
      const listenCallbacks = {
        onCompleted: (_id: string, piece: string) => {
          if (!current()) return;
          const clean = piece.trim();
          if (!clean) return;
          textRef.current = textRef.current ? `${textRef.current} ${clean}` : clean;
          partialRef.current = "";
          const atSeconds = Math.max(0, Math.round((Date.now() - Date.parse(call.startTime)) / 1000));
          segmentsRef.current = [...segmentsRef.current, { at: atSeconds, text: clean }];
          setSegments(segmentsRef.current);
          setPartial("");
          // Write-through per piece: a reload or crash loses at most this piece.
          void writesRef.current.track(appendFullText(call.id, clean, atSeconds), noteSaved);
          // A completed line goes to the check at once (option C).
          checkRef.current?.updateText(runningText(), true, textRef.current.length);
          // Issue 379: the 20-second "no check answered" clock runs from the first words.
          armCheckWait();
        },
        onPartial: (_id: string, live: string) => {
          if (!current()) return;
          partialRef.current = live.trim();
          setPartial(partialRef.current);
          // The in-progress turn is part of the running text the check sees.
          checkRef.current?.updateText(runningText(), false, textRef.current.length);
          // Issue 379: the 20-second "no check answered" clock starts on the first partial words too.
          if (partialRef.current) armCheckWait();
        },
        // Issue 199's stale-session guard first (a superseded session can't seed the next
        // reconnect), then issue 197's seeding: the state on screen, for the next monitor.
        onHearing: (s: Hearing) => { if (!current()) return; hearingRef.current = s; setHearing(s); },
        onProblem: (kind: "c" | "d") => {
          // Issue 205: a hang-up is saving; no problem card or pill while it saves.
          if (!current() || savingRef.current) return;
          if (!everConnectedRef.current) {
            // Before the first connection this is the connecting state's own problem card.
            if (sourceRef.current?.stream.getAudioTracks()[0]?.readyState === "ended") setMicStopped(true);
            connectPhaseRef.current = "failed";
            setConnectPhase("failed");
            return;
          }
          sessionProblemRef.current = true;
          setSessionDown(true);
          problemSourceRef.current = "listen";
          problemRef.current = kind;
          setProblem(kind);
          // A retry in progress has failed; the new kind shows (f, if the mic is still stopped,
          // stays on top: its retry runs on to its own answer).
          if (retryKindRef.current !== "mic") endRetry(true);
        },
        // Issue 144: the connection came back by itself; its c clears (issue 150's rule:
        // only the session coming back clears a session problem). That is a real success only
        // for a Try again on the session's own c; a d's retry runs on to its own answer.
        onRecovered: () => {
          if (!current()) return;
          const ownC = problemSourceRef.current === "listen" && problemRef.current === "c";
          sessionProblemRef.current = false;
          setSessionDown(false);
          if (problemRef.current === "c") problemRef.current = null;
          setProblem((p) => (p === "c" ? null : p));
          if (ownC && retryKindRef.current !== "mic") endRetry(false);
        },
        onMicStopped: () => {
          // While a hang-up is saving, no problem card or pill may show (same rule as c and d).
          if (current() && !savingRef.current) setMicStopped(true);
        },
        onEnded: () => {
          // Only the session this screen owns may stop it (never a stale or closing one, nor during saving).
          if (!current() || savingRef.current) return;
          stopSessionRef.current("closed");
        },
      };
      const listening = scriptedRef.current
        ? await startScriptedListening(listenCallbacks)
        : await startListening(source.stream, listenCallbacks, {
            demoPlayback: call.demo === true,
            // Slice 49 (issue 14): the call's language for the speech-to-text hint.
            lang: call.lang ?? "en",
            // Issue 197: after Try again the new monitor starts from what the screen shows
            // (never reset to "hearing": that would claim to hear a silent room).
            initialHearing: hearingRef.current,
            // Issue 415: superseding this attempt empties its microphone hold.
            signal: controller.signal,
          });
      if (!current()) {
        // Superseded while it connected: close it; the newer attempt owns the screen.
        listening.close();
        return false;
      }
      listeningRef.current = listening;
      // Slice 47: real success. startListening resolves only once the session's data channel
      // is open (lib/transcription/session.ts), so the problem clears here and not on the press.
      const first = !everConnectedRef.current;
      everConnectedRef.current = true;
      sessionProblemRef.current = false;
      setSessionDown(false);
      setProblem(null);
      // Issue 197: the monitor keeps the screen's hearing state (initialHearing), so a reconnect
      // in a silent room never claims to hear. Only "Start again" resets it (see startAgain).
      setSessionStart(Date.now());
      // Issue 379: after a reconnect with words already heard, the check for them starts now.
      if (textRef.current.trim() || partialRef.current.trim()) armCheckWait();
      connectPhaseRef.current = "connected";
      setConnectPhase("connected");
      connectRetryingRef.current = false;
      setConnectRetrying(false);
      const bar = listeningBarStore.get();
      if (bar) {
        // Designer 4:02Z: the timer starts at 0:00 once connected (first connection).
        listeningBarStore.set({ ...bar, connecting: false, connectFailed: false, ...(first ? { startedAt: Date.now() } : {}) });
      }
      if (source.stream.getAudioTracks()[0]?.readyState === "live") setMicStopped(false);
      if (first) {
        // The bars turn green and cross-fade into the live screen; reduced motion hides the overlay.
        setJustConnected(true);
        if (justConnectedTimerRef.current) clearTimeout(justConnectedTimerRef.current);
        justConnectedTimerRef.current = setTimeout(() => {
          justConnectedTimerRef.current = null;
          setJustConnected(false);
        }, CONNECT_FADE_MS);
      }
      return true;
    } catch {
      if (!current() || savingRef.current) return false;
      if (!everConnectedRef.current) {
        // The connecting state's own problem card ("I couldn't start listening").
        if (sourceRef.current?.stream.getAudioTracks()[0]?.readyState === "ended") setMicStopped(true);
        connectPhaseRef.current = "failed";
        setConnectPhase("failed");
        connectRetryingRef.current = false;
        setConnectRetrying(false);
        return false;
      }
      sessionProblemRef.current = true;
      setSessionDown(true);
      problemSourceRef.current = "listen";
      const kind = navigator.onLine ? "d" : "c";
      problemRef.current = kind;
      setProblem(kind);
      return false;
    }
  }, [endRetry, armCheckWait, noteSaved]);

  // Designer connecting state: "Try again" on the failed card. The card stays until it really
  // connects; the button says "Trying again…" with aria-busy while the attempt runs.
  const retryConnect = useCallback(async (): Promise<boolean> => {
    if (connectRetryingRef.current || savingRef.current) return false;
    connectRetryingRef.current = true;
    setConnectRetrying(true);
    if (connectRetryTimerRef.current) clearTimeout(connectRetryTimerRef.current);
    preloadEarlyAudioWorklet();
    // Issue 415: empty the old hold before a new microphone opens. connect() is later.
    connectAbortRef.current?.abort();
    const track = sourceRef.current?.stream.getAudioTracks()[0];
    if (!sourceRef.current || track?.readyState === "ended") {
      // The old microphone has ended: open a new one, then connect. Leaving supersedes this open.
      const before = connectRunRef.current;
      sourceRef.current?.stop();
      sourceRef.current = null;
      try {
        const demo = callRef.current?.demo === true;
        const source = await openSource(scriptedRef.current, demo, fixtureName(window.location.search));
        if (before !== connectRunRef.current || savingRef.current) {
          source.stop();
          connectRetryingRef.current = false;
          setConnectRetrying(false);
          return false;
        }
        adoptSource(source);
      } catch (error) {
        connectRetryingRef.current = false;
        setConnectRetrying(false);
        if (before !== connectRunRef.current || savingRef.current) return false;
        const kind = error instanceof AudioSourceError ? error.kind : "b";
        router.replace(`/problem?kind=${kind}`);
        return false;
      }
    }
    const attempt = connect();
    const run = connectRunRef.current;
    connectRetryTimerRef.current = setTimeout(() => {
      connectRetryTimerRef.current = null;
      if (run === connectRunRef.current && connectRetryingRef.current) {
        connectRetryingRef.current = false;
        setConnectRetrying(false);
      }
    }, CONNECT_FAIL_MS);
    const ok = await attempt;
    if (run === connectRunRef.current) {
      if (connectRetryTimerRef.current) clearTimeout(connectRetryTimerRef.current);
      connectRetryTimerRef.current = null;
      connectRetryingRef.current = false;
      setConnectRetrying(false);
    }
    return ok;
  }, [connect, router]);

  // Issue 144: "Try again" after the phone cut the microphone off (state f): the
  // same call carries on with a fresh microphone and a new session; notes and
  // level are kept.
  const restartMicrophone = useCallback(async (): Promise<"ok" | "failed" | "superseded"> => {
    if (scriptedRef.current || callRef.current?.demo) return "failed";
    preloadEarlyAudioWorklet();
    // Issue 415: close the live session and empty its hold before a new microphone opens.
    connectAbortRef.current?.abort();
    listeningRef.current?.close();
    listeningRef.current = null;
    // Hanging up or leaving the screen while the microphone opens supersedes this attempt.
    const before = connectRunRef.current;
    sourceRef.current?.stop();
    sourceRef.current = null;
    let source: AudioSource;
    try {
      source = await openMicrophone();
    } catch (error) {
      if (before !== connectRunRef.current) return "superseded";
      // The browser now refuses or has no microphone: that is a, or b, with its own page.
      const kind = error instanceof AudioSourceError ? error.kind : "b";
      router.replace(`/problem?kind=${kind}`);
      return "superseded";
    }
    if (before !== connectRunRef.current || savingRef.current) {
      source.stop();
      return "superseded";
    }
    sourceRef.current = source;
    // Slice 48 Try again acceptance: f clears only once the new track is live and the
    // session is open (audio flowing), never on the press.
    const attempt = connect();
    const run = connectRunRef.current;
    const ok = await attempt;
    if (run !== connectRunRef.current) return "superseded";
    if (!ok) {
      // The new microphone opened but listening did not start: do not leave it live while f says stopped.
      source.stop();
      if (sourceRef.current === source) sourceRef.current = null;
      return "failed";
    }
    if (source.stream.getAudioTracks()[0]?.readyState !== "live") {
      source.stop();
      if (sourceRef.current === source) sourceRef.current = null;
      const opened = listeningRef.current as Listening | null;
      opened?.close();
      listeningRef.current = null;
      return "failed";
    }
    setMicStopped(false);
    setRetryFailed(false);
    return "ok";
  }, [connect, router]);
  restartMicrophoneRef.current = restartMicrophone;

  // Slice 37 Part B (B1, B2): listening stops itself. The transcription connection closes and
  // the microphone stops, so nothing more is sent or billed; the call, notes and timer are kept
  // and the person stays here (they may still be on the phone).
  const stopSessionRef = useRef<(why: SessionEnd) => void>(() => {});
  const stoppedAtRef = useRef(0);
  stopSessionRef.current = (why: SessionEnd) => {
    stoppedAtRef.current = Date.now();
    connectAbortRef.current?.abort();
    const listening = listeningRef.current;
    listeningRef.current = null;
    // Close the session first: stopping the track fires track:ended while session.ts's
    // listener is still attached, which would raise the microphone problem (f).
    listening?.close();
    sourceRef.current?.stop();
    sourceRef.current = null;
    setSessionStart(null);
    setStopped(why);
  };
  useSessionLimit(sessionStart, hearing, (why) => stopSessionRef.current(why));

  // "Start again": the same call, a new session (a new secret) and a new 45 minutes. Busy until
  // the session is really open; on failure the existing failure state shows.
  const startAgain = useCallback(async () => {
    if (restartingRef.current || savingRef.current) return;
    restartingRef.current = true;
    setRestarting(true);
    preloadEarlyAudioWorklet();
    // Issue 415: the stopped session's hold is already closed; abort any start still opening
    // before a new microphone opens.
    connectAbortRef.current?.abort();
    // Hanging up or leaving the screen while the microphone opens supersedes this attempt.
    const before = connectRunRef.current;
    try {
      if (!sourceRef.current) {
        const demo = callRef.current?.demo === true;
        const source = await openSource(scriptedRef.current, demo, fixtureName(window.location.search));
        if (before !== connectRunRef.current || savingRef.current) {
          source.stop();
          restartingRef.current = false;
          setRestarting(false);
          return;
        }
        adoptSource(source);
      }
    } catch (error) {
      restartingRef.current = false;
      setRestarting(false);
      if (before !== connectRunRef.current || savingRef.current) return;
      // The microphone can't be opened again: the same problem page as at the start.
      const kind = error instanceof AudioSourceError ? error.kind : "b";
      router.replace(`/problem?kind=${kind}`);
      return;
    }
    // A fresh session's monitor starts from "hearing"; the person pressed to start again.
    hearingRef.current = "hearing";
    setHearing("hearing");
    const ok = await connect();
    restartingRef.current = false;
    setRestarting(false);
    // The stopped card gives way to the session: to listening when it opens, to the
    // existing failure card (d, or c offline) when it fails.
    setStopped(null);
    if (!ok) {
      // The new microphone opened but listening did not start: do not leave it live.
      const source = sourceRef.current;
      source?.stop();
      if (source && sourceRef.current === source) sourceRef.current = null;
      return;
    }
    if (savingRef.current) return;
    setMicStopped(false);
    setRetryFailed(false);
  }, [connect, router]);

  const endListening = useCallback(
    async (hungUp: boolean) => {
      if (savingRef.current) return;
      savingRef.current = true;
      const call = callRef.current;
      // This call ended at the press. A later start or reload must never resume it,
      // even if the last check or the save is still waiting.
      const clearActiveSession = () => {
        if (call && sessionStorage.getItem(ACTIVE_CALL_KEY) === call.id) sessionStorage.removeItem(ACTIVE_CALL_KEY);
      };
      clearActiveSession();
      setSaving(true);
      const bar = listeningBarStore.get();
      if (bar) listeningBarStore.set({ ...bar, saving: true });
      // PM 2026-12-27: the mic stops at the press, before anything waits.
      sourceRef.current?.stop();
      sourceRef.current = null;
      // V4-5: nothing queued may change the screen after the call ends.
      if (queueTimerRef.current) clearTimeout(queueTimerRef.current);
      queueTimerRef.current = null;
      pendingRef.current = { warning: null, notes: null };
      if (call) {
        void writesRef.current.track(setCallOutcome(call.id, callOutcome(levelRef.current)));
      }
      if (!call) {
        checkRef.current?.stop();
        listeningBarStore.set(null);
        router.push("/my-calls");
        return;
      }
      // V4-5: the after-call card shows AT ONCE (never through the 3s queue) and the save
      // starts at once too: the countdown never delays saving. Open now, the count reaching 0
      // or See the summary navigates.
      const startedStop = levelRef.current.level === "stop";
      hungUpAtEndRef.current = hungUp;
      const wordsAtPress = [textRef.current, partialRef.current].filter(Boolean).join(" ");
      const noWords = !wordsAtPress.trim();
      const waitingForLastWords = !startedStop && !noWords;
      if (call) {
        const warning = levelRef.current.level !== "ok";
        const elapsed = Math.max(0, Date.now() - Date.parse(call.startTime));
        const b = listeningBarStore.get();
        if (b) listeningBarStore.set({ ...b, saving: false, stopped: true, stoppedElapsedMs: elapsed, stopShowing: false, problem: null });
        if (hungUp) {
          const note = tRef.current.listening.v4.after.hungUpNote;
          setLevelState((prev) => ({ ...prev, ownNotes: [...prev.ownNotes, { after: prev.notes.length, text: note }] }));
        }
        setSaving(false);
        afterShownAtRef.current = Date.now();
        setAfterStop(false);
        // Wait only for the last words and check, never storage. No words or an
        // existing STOP: show the buttons and count at the press.
        setAfterCall({
          url: summaryUrl(call.id),
          hungUp,
          warning,
          count: 5,
          held: false,
          opening: false,
          waiting: waitingForLastWords,
        });
      }
      // The finished words already on their way and the last check share one 10 s bound.
      if (waitingForLastWords) {
        const deadline = Date.now() + 10_000;
        try {
          await listeningRef.current?.finish(Math.max(0, deadline - Date.now()));
        } catch {
          // Save what we have.
        }
        const finalText = [textRef.current, partialRef.current].filter(Boolean).join(" ");
        if (finalText.trim()) {
          await checkRef.current?.finishLast(finalText, textRef.current.length, Math.max(0, deadline - Date.now()));
        }
      }
      checkRef.current?.stop();
      // The press's outcome was saved above. The later transaction records the
      // final check; endCall flushes these writes before opening the summary.
      if (waitingForLastWords) {
        void writesRef.current.track(setCallOutcome(call.id, callOutcome(levelRef.current)));
      }
      saveDoneRef.current = endCall({
        hungUp,
        router,
        // A late save must not clear the key of a newer call.
        clearActiveSession,
        navigate: () => {},
        listen: {
          callId: call.id,
          startedAt: Date.parse(call.startTime),
          finish: async () => {
            // Already STOP: finish the transcription as on the ordinary after-call
            // screen, while the buttons and countdown are already visible.
            if (startedStop && !noWords) await listeningRef.current?.finish();
          },
          close: () => {
            // Issue 195: a connect still pending closes its own session when it lands. Not
            // before finish: the live session's last words arrive through its callbacks.
            connectRunRef.current += 1;
            connectAbortRef.current?.abort();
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
      // Opening the summary awaits saveDoneRef, but the last-check result must
      // be visible as soon as it is known, even when saving never settles.
      if (waitingForLastWords) {
        if (levelRef.current.level === "stop") {
          setAfterCall(null);
          setAfterStop(true);
        } else {
          setAfterCall((a) => (a ? { ...a, waiting: false, warning: levelRef.current.level !== "ok" } : a));
        }
      }
      await saveDoneRef.current;
    },
    [router],
  );

  // PM 2026-12-27: leaving or reloading during the last-words wait still saves the call.
  useEffect(() => {
    const save = () => {
      const call = callRef.current;
      if (!call || !savingRef.current) return;
      void setCallOutcome(call.id, callOutcome(levelRef.current));
    };
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, []);

  const stopListeningRef = useRef<() => void>(() => {});
  const startRunRef = useRef(0);
  stopListeningRef.current = () => void endListening(false);

  // Designer 4:02Z: Cancel (bottom bar) and Go back (failed card) leave the connecting screen
  // for where the person came from, closing the microphone and superseding the pending start.
  const goBack = useCallback(() => {
    connectRunRef.current += 1;
    connectAbortRef.current?.abort();
    listeningRef.current?.close();
    listeningRef.current = null;
    sourceRef.current?.stop();
    sourceRef.current = null;
    listeningBarStore.set(null);
    const leave = () => {
      if (window.history.length > 1) router.back();
      else router.push("/my-calls");
    };
    // Issues 419, 420: a call that never connected heard nothing, so My calls must not list it
    // ("No warning signs" would be untrue). A resumed call that has words is kept.
    const call = callRef.current;
    if (call && !everConnectedRef.current && heardNothing(call)) {
      callRef.current = null;
      sessionStorage.removeItem(ACTIVE_CALL_KEY);
      void deleteCall(call.id).catch(() => {}).finally(leave);
    } else leave();
  }, [router]);

  // Open the audio source and the call, then connect.
  useEffect(() => {
    let cancelled = false;
    // The demo sample's mid-open cancel: aborting stops a discarded run from
    // connecting or starting after a double-run or an unmount mid-fetch.
    const controller = new AbortController();
    // Issue 166: the run that owns the start spends the press, whether it opens, fails
    // or is unmounted first. In development React mounts twice; the discarded first run
    // is followed at once by a new run, so it leaves the press to that run.
    const run = ++startRunRef.current;
    (async () => {
      let source: AudioSource;
      preloadEarlyAudioWorklet();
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
        // Storage that cannot be read is treated as no live call: One more step, never a blank page.
        const live = isReloadOfListening() && (await hasResumableCall().catch(() => false));
        if (cancelled) return;
        if (!live) {
          spendStart();
          router.replace("/allow-microphone");
          return;
        }
      }
      try {
        source = await openSource(scriptedRef.current, demoSample, fixture, controller.signal);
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
      // The scripted source and the sample call show the live screen at once; a real call (and
      // a dev fixture) shows the designer's connecting state (4:02Z) until it connects, and
      // never says it can hear the call before then.
      const showEarly = scriptedRef.current || demoSample;
      // The press is spent: Back, Forward or a later visit to /listening needs a new one.
      if (realMicrophone) spendStart();
      adoptSource(source);
      let call: CallRecord;
      try {
        call = await openCall(demoSample);
      } catch {
        // The call could not be made or read on this device. Nothing can be saved, so nothing may listen.
        if (sourceRef.current === source) sourceRef.current = null;
        source.stop();
        if (cancelled) return;
        router.replace("/problem?kind=d");
        return;
      }
      if (cancelled) return;
      callRef.current = call;
      // Issue 345: a real call clears the remembered sample start; a sample keeps it.
      if (call.demo !== true) clearSampleReturn();
      tRef.current = messages(call.lang ?? "en");
      textRef.current = call.fullText;
      partialRef.current = "";
      segmentsRef.current = callSegments(call);
      setSegments(segmentsRef.current);
      setSaidIt(sessionStorage.getItem(SAID_IT_KEY(call.id)) === "1");
      notesWrittenRef.current = call.notes.length;
      noteTimesRef.current = call.noteTimes ? [...call.noteTimes] : [];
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
          uncounted: call.moreReasons,
          ...(dismissed || call.verdict === "ok" ? {} : restoredSigns(call)),
        };
        outcomeWrittenRef.current = JSON.stringify(callOutcome(levelRef.current));
        shownRef.current = levelRef.current;
        setLevelState(levelRef.current);
      }
      void getHelper()
        .then((h) => {
          helperRecordRef.current = h ?? null;
          setPersonSet(!!(h && (h.name?.trim() || h.email?.trim() || h.phone?.trim())));
          setHelper(h && h.phone ? { name: h.name || tRef.current.summary.yourHelper, phone: h.phone } : null);
        })
        .catch(() => {});
      setEmailFields({
        helperEmailedAt: call.helperEmailedAt,
        helperEmailFailed: call.helperEmailFailed,
      });
      if (showEarly) {
        everConnectedRef.current = true;
        connectPhaseRef.current = "connected";
        setConnectPhase("connected");
      } else {
        everConnectedRef.current = false;
        connectPhaseRef.current = "connecting";
        setConnectPhase("connecting");
      }
      const bar = {
        startedAt: Date.parse(call.startTime),
        onStop: () => stopListeningRef.current(),
        saving: false,
        sampleDemo: call.demo === true,
        connecting: !showEarly,
        connectFailed: false,
        onCancel: goBack,
        // Restored after a reload: levelRef already holds the call's warning.
        // levelState in this effect's closure is still the previous render.
        level: levelRef.current.level,
      };
      setIsDemo(call.demo === true);
      listeningBarStore.set(bar);
      setCleared(true);
      setReady(true);
      await connect();
    })();
    return () => {
      cancelled = true;
      controller.abort();
      setTimeout(() => {
        if (startRunRef.current === run) spendStart();
      }, 0);
      connectRunRef.current += 1; // issue 195: a pending connect closes itself
      connectAbortRef.current?.abort();
      listeningRef.current?.close();
      listeningRef.current = null;
      sourceRef.current?.stop();
      sourceRef.current = null;
      listeningBarStore.set(null);
    };
  }, [connect, router, goBack]);

  // The in-call check (#21): created once the screen is ready, stopped on
  // unmount or when listening stops. The level state it keeps is what wave C
  // shows; wave B adds no UI for it.
  useEffect(() => {
    if (!ready) return;
    const client = createCheckClient(
      {
      onLevel: (next) => {
        // Issue 379: a check answered in this session; the bar may now say "No warning signs".
        if (next.notesSeq >= 0 && !checkAnsweredRef.current) {
          checkAnsweredRef.current = true;
          setCheckAnswered(true);
          setCheckWaitOver(false);
          if (checkWaitTimerRef.current) {
            clearTimeout(checkWaitTimerRef.current);
            checkWaitTimerRef.current = null;
          }
        }
        levelRef.current = next;
        // V4-3: queue the visible change so warnings and new lines never land together.
        // STOP is never held back: it shows at once, with its notes (the causing line and
        // its tag are visible under the card). Everything else is coalesced: one pending
        // warning ahead of one pending notes state, at least 3 s apart.
        const shown = shownRef.current;
        const warningChanged =
          next.level !== shown.level ||
          (next.level === "careful"
            ? JSON.stringify(cardReason(next)) !== JSON.stringify(cardReason(shown))
            : JSON.stringify(next.reasons) !== JSON.stringify(shown.reasons));
        const notesAdded = next.notes.length > shown.notes.length || (next.level === "careful" && noteLines(next) !== noteLines(shown));
        const pump = () => {
          queueTimerRef.current = null;
          const pending = pendingRef.current;
          const head = pending.warning ?? pending.notes;
          if (!head) return;
          const now = Date.now();
          const wait = lastChangeAtRef.current === 0 ? 0 : lastChangeAtRef.current + 3000 - now;
          if (wait > 0) {
            queueTimerRef.current = setTimeout(pump, wait);
            return;
          }
          if (pending.warning) pending.warning = null;
          else pending.notes = null;
          shownRef.current = head;
          setLevelState(head);
          lastChangeAtRef.current = Date.now();
          if (pendingRef.current.warning ?? pendingRef.current.notes) queueTimerRef.current = setTimeout(pump, 3000);
        };
        // STOP and a false-alarm dismissal never wait: the screen answers the call and the tap at once.
        const dismissed = next.dismissedAt !== shown.dismissedAt;
        if ((next.level === "stop" && shown.level !== "stop") || dismissed || (next.level === "ok" && shown.level !== "ok")) {
          if (queueTimerRef.current) clearTimeout(queueTimerRef.current);
          queueTimerRef.current = null;
          pendingRef.current = { warning: null, notes: null };
          shownRef.current = next;
          setLevelState(next);
          lastChangeAtRef.current = Date.now();
        } else if (warningChanged || notesAdded) {
          if (warningChanged) {
            pendingRef.current.warning = notesAdded
              ? { ...next, notes: next.notes.slice(0, shown.notes.length), signs: next.signs.filter((s) => s.id === next.onCard || shown.signs.some((was) => was.id === s.id)) }
              : next;
            pendingRef.current.notes = notesAdded ? next : null;
          } else if (notesAdded) {
            pendingRef.current.notes = next;
          }
          if (queueTimerRef.current === null) pump();
        }
        // Each new note is written through as it appears (appendNote).
        const call = callRef.current;
        if (call) {
          const atSeconds = Math.max(0, Math.round((Date.now() - Date.parse(call.startTime)) / 1000));
          for (let i = notesWrittenRef.current; i < next.notes.length; i += 1) {
            noteTimesRef.current[i] = atSeconds;
            void writesRef.current.track(appendNote(call.id, next.notes[i], atSeconds), noteSaved);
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
          try {
            sessionStorage.setItem(SIGNS_KEY(call.id), JSON.stringify({ signs: next.signs, onCard: next.onCard } satisfies Signs));
          } catch {
            /* storage is full or off: a reload uses the saved call */
          }
        }
      },
      onUnavailable: () => {
        // Both providers failed: §4.8 d, notes and timer kept (§4.8). Checking
        // carries on underneath; the next good check clears it.
        // Issue 150: a session problem already on screen keeps its source, so "Try
        // again" still reconnects and a later good check can't clear it.
        if (!sessionProblemRef.current) problemSourceRef.current = "check";
        problemRef.current = problemRef.current ?? "d";
        setProblem((p) => p ?? "d");
        // Slice 47: a check-source "Try again" failed (or timed out): d stays, the button is back.
        if (!sessionProblemRef.current && retryKindRef.current === "check") endRetry(true);
      },
      onRecovered: () => {
        if (sessionProblemRef.current) return;
        if (problemSourceRef.current === "check") setProblem((p) => (p === "d" ? null : p));
        // Slice 47: the retry worked; d has gone.
        if (retryKindRef.current === "check") endRetry(false);
      },
      },
      // Issue 103: after a reload into a long call, the saved notes stay on screen past the first cut.
      { restoredNotes: callRef.current?.notes ?? [], initialState: levelRef.current, lang: callRef.current?.lang ?? "en" },
    );
    checkRef.current = client;
    if (textRef.current.trim()) client.updateText(runningText(), true, textRef.current.length);
    return () => {
      if (queueTimerRef.current) clearTimeout(queueTimerRef.current);
      queueTimerRef.current = null;
      pendingRef.current = { warning: null, notes: null };
      client.stop();
      checkRef.current = null;
    };
  }, [ready, endRetry, noteSaved]);

  // Slice 47: timers end with the screen.
  useEffect(
    () => () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
      if (connectRetryTimerRef.current) clearTimeout(connectRetryTimerRef.current);
      if (justConnectedTimerRef.current) clearTimeout(justConnectedTimerRef.current);
      if (checkWaitTimerRef.current) clearTimeout(checkWaitTimerRef.current);
    },
    [],
  );

  // Designer connecting state (4:02Z): the slow hint after 8 s, the failed card after 15 s.
  useEffect(() => {
    if (connectPhase !== "connecting") return;
    setConnectSlow(false);
    const slow = setTimeout(() => setConnectSlow(true), CONNECT_SLOW_MS);
    const fail = setTimeout(() => {
      if (connectPhaseRef.current === "connecting") {
        if (sourceRef.current?.stream.getAudioTracks()[0]?.readyState === "ended") setMicStopped(true);
        connectPhaseRef.current = "failed";
        setConnectPhase("failed");
      }
    }, CONNECT_FAIL_MS);
    return () => {
      clearTimeout(slow);
      clearTimeout(fail);
    };
  }, [connectPhase]);

  // Designer connecting state: focus stays on Cancel while connecting, and moves to Try again
  // when the failed card replaces the connecting bar.
  useEffect(() => {
    if (!cleared) return;
    if (connectPhase === "connecting") {
      // Issue 382: with a restored warning there is no Cancel to focus; focus goes where it does
      // after a failed reconnect (the warning's own button, in view).
      if (restoredWarning) {
        // Designer, PR 495: after a reload, focus the warning heading, never I hung up or Stop.
        const focusHead = () => document.querySelector<HTMLElement>(".v4-stop-head, .v4-careful-head")?.focus({ preventScroll: true });
        focusHead();
        requestAnimationFrame(focusHead);
      } else cancelRef.current?.focus();
    } else if (connectPhase === "failed") {
      // Issue 382: with a restored warning, keep the person at the warning heading, never on
      // I hung up, Stop, or Try again under it.
      if (restoredWarning) {
        const focusHead = () => document.querySelector<HTMLElement>(".v4-stop-head, .v4-careful-head")?.focus({ preventScroll: true });
        focusHead();
        requestAnimationFrame(focusHead);
      } else retryButtonRef.current?.focus();
    }
  }, [cleared, connectPhase, restoredWarning]);

  // A failed Try again gives focus back to Try again when it re-enables (a disabled button
  // loses focus), unless the person has moved on to something else.
  useEffect(() => {
    if (retryWasBusyRef.current && !connectRetrying) {
      const active = document.activeElement;
      if (restoredWarning) {
        if (!active || active === document.body || active === retryButtonRef.current) {
          document.querySelector<HTMLElement>(".v4-stop-head, .v4-careful-head")?.focus({ preventScroll: true });
        }
      } else if (!active || active === document.body || active === retryButtonRef.current) retryButtonRef.current?.focus();
    }
    retryWasBusyRef.current = connectRetrying;
  }, [connectRetrying, restoredWarning]);

  // Issue 144: back from the background or a locked screen. The phone suspends
  // audio there: resume it, and check the microphone is still live.
  useEffect(() => {
    if (!ready) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      sourceRef.current?.resume?.();
      listeningRef.current?.resume();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [ready]);

  // Screen Wake Lock while listening (packet §4.4), re-acquired when the page
  // becomes visible again, released when listening stops itself (or the screen
  // leaves). Unsupported: show the tip once.
  useEffect(() => {
    if (!ready || stopped) return;
    const wakeLock = (navigator as Navigator & { wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } }).wakeLock;
    if (!wakeLock) {
      if (!localStorage.getItem(WAKE_TIP_KEY)) {
        localStorage.setItem(WAKE_TIP_KEY, "1");
        setWakeTip(true);
      }
      return;
    }
    let active = true;
    const release = (s: WakeLockSentinelLike | null) => {
      if (s) void s.release().catch(() => {});
    };
    const acquire = () => {
      wakeLock
        .request("screen")
        .then((s) => {
          if (!active) {
            // The screen stopped or left while the request was in flight.
            release(s);
            return;
          }
          release(wakeRef.current);
          wakeRef.current = s;
        })
        .catch(() => {});
    };
    acquire();
    const onVisible = () => {
      if (document.visibilityState === "visible") acquire();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      release(wakeRef.current);
      wakeRef.current = null;
    };
  }, [ready, stopped]);

  // Slice 47 (issue 149): the bar's status line says a problem that starts during Be careful or
  // STOP once (the card waits for calm then). At calm the card shows the title itself. Clearing
  // says nothing.
  useEffect(() => {
    if (!shownProblem) {
      if (announceTimerRef.current) clearTimeout(announceTimerRef.current);
      announceTimerRef.current = null;
      setAnnouncement("");
      return;
    }
    if (levelRef.current.level !== "ok") setAnnouncement(PROBLEMS[shownProblem].title);
  }, [shownProblem]);

  // STOP: "I hung up" in the panel is the one way out (packet §4.6).
  // Slice 47: the pill shows a problem at every level, and the bar's status line its words.
  // Issue 244: one Stop button at a time — the bottom one on tall portrait layouts with no
  // problem card and no STOP; otherwise the top bar's.
  // Before paint, so the label changes in the same frame as the card (issue 435: "at once").
  useLayoutEffect(() => {
    const bar = listeningBarStore.get();
    // V4-5: on the after-call screen the pill stays "Stopped listening" and there is no buzz
    // or Stop button; the bar store must not drift back on any re-run.
    const stopShowing = !callEnded && levelState.level === "stop";
    // One small floating bar at the bottom carries Stop on tall screens; short screens keep
    // Stop in the top bar (never two buttons).
    const bottomStop = bottomBar;
    // Slice 37 Part B: the stopped pill is driven from state here, so the bar can never drift
    // from `stopped` (stuck on "Stopped", or stuck on "Problem" after Try again succeeds).
    const stoppedOn = !!stopped || callEnded;
    const stoppedElapsedMs = callEnded
      ? bar?.stoppedElapsedMs
      : stoppedOn && bar ? Math.max(0, stoppedAtRef.current - bar.startedAt) : undefined;
    const connectingOn = !callEnded && connectPhase === "connecting";
    const connectFailedOn = !callEnded && connectPhase === "failed";
    const problemOn = callEnded ? null : shownProblem;
    const announcementOn = callEnded ? "" : announcement;
    // Issue 382: while reconnecting or after a failed reconnect with a restored warning, the
    // pill says "Not listening".
    const notHearingOn = !callEnded && (notHearing || restoredWarning);
    if (
      bar &&
      (!!bar.stopShowing !== stopShowing ||
        (bar.problem ?? null) !== problemOn ||
        !!bar.notHearing !== notHearingOn ||
        (bar.problemAnnouncement ?? "") !== announcementOn ||
        !!bar.stopped !== stoppedOn ||
        bar.stoppedElapsedMs !== stoppedElapsedMs ||
        !!bar.bottomStop !== bottomStop ||
        !!bar.connecting !== connectingOn ||
        !!bar.connectFailed !== connectFailedOn ||
        (bar.level ?? "ok") !== levelState.level)
    ) {
      listeningBarStore.set({
        ...bar,
        stopShowing,
        problem: problemOn,
        notHearing: notHearingOn,
        problemAnnouncement: announcementOn,
        stopped: stoppedOn,
        stoppedElapsedMs,
        bottomStop,
        connecting: connectingOn,
        connectFailed: connectFailedOn,
        level: levelState.level,
      });
    }
  }, [levelState.level, ready, cleared, shownProblem, notHearing, restoredWarning, announcement, stopped, bottomBar, connectPhase, callEnded]);

  useEffect(() => {
    if (!ready || levelState.level !== "stop" || stopEmailStartedRef.current || !helperEmailLive()) return;
    const call = callRef.current;
    const helperRecord = helperRecordRef.current;
    if (!call || call.demo || call.helperEmailedAt) return;
    if (!helperRecord?.email?.trim() || !EMAIL_PATTERN.test(helperRecord.email.trim())) return;
    stopEmailStartedRef.current = true;
    setStopEmailSending(true);
    void (async () => {
      try {
        // #73: the record still says "ok" mid-call; send what STOP is showing now.
        // Issue 383: the line follows the send result (sent or failed), never "a send was started";
        // the request has a time limit, so a hung send leaves "Emailing…" and shows the failure line.
        const { result, sentAt, error, consent } = await sendHelperEmailForCallDetailed(call, helperRecord, "stop", {
          verdict: "stop",
          reasons: levelRef.current.reasons.map((r) => ({ quote: r.quote, why: r.why })),
        });
        // The result and timestamp come from the send itself, even if a storage
        // read or the record of the email is still waiting.
        if (sentAt) {
          if (callRef.current?.id === call.id) {
            callRef.current = { ...callRef.current, helperEmailedAt: sentAt, helperEmailFailed: false };
          }
          setEmailFields({ helperEmailedAt: sentAt, helperEmailFailed: undefined });
        } else if (result === "failed") {
          // Issue 328 PR (2): the server decides, not the phone. A refused
          // send for "no" shows the refusal words, not the failure line;
          // "Call Sarah" stays. STOP keeps its line for "no".
          if (error === "not_confirmed" && consent === "no") {
            setEmailFields((previous) => ({ ...previous, helperEmailNotConfirmed: true }));
            void noteConsentAnswer(helperRecord.email.trim(), "no");
          } else {
            setEmailFields((previous) => ({ ...previous, helperEmailFailed: true }));
            if (error === "not_confirmed" && consent === "waiting" && helperRecord.email.trim()) {
              void noteConsentAnswer(helperRecord.email.trim(), "waiting");
            }
          }
        }
      } finally {
        setStopEmailSending(false);
      }
    })();
  }, [levelState.level, ready]);

  const openAfterStopSummary = useCallback(() => {
    const call = callRef.current;
    if (!call) return;
    setAfterStop(false);
    setAfterCall({
      url: summaryUrl(call.id),
      hungUp: hungUpAtEndRef.current,
      warning: true,
      count: 0,
      held: false,
      opening: true,
    });
  }, []);

  const onFalseAlarm = useCallback(() => {
    checkRef.current?.falseAlarm(tRef.current.listening.falseAlarmNote);
    const call = callRef.current;
    if (call) void writesRef.current.track(appendNote(call.id, tRef.current.listening.falseAlarmNote), noteSaved);
    if (afterStop && call) {
      setAfterStop(false);
      afterShownAtRef.current = Date.now();
      // Record the false alarm as during a call. The after-call card then shows
      // hungUp and warning as they really are (no Well done unless I hung up
      // was pressed on a warning).
      setAfterCall({
        url: summaryUrl(call.id),
        hungUp: hungUpAtEndRef.current,
        warning: levelRef.current.level !== "ok",
        count: 5,
        held: false,
        opening: false,
      });
      void writesRef.current.track(setCallOutcome(call.id, callOutcome(levelRef.current)));
    }
  }, [afterStop, noteSaved]);

  useEffect(() => {
    if (levelState.level !== "ok") setJustSaid(false);
  }, [levelState.level]);
  const onSaidIt = useCallback(() => {
    const call = callRef.current;
    if (call) sessionStorage.setItem(SAID_IT_KEY(call.id), "1");
    setSaidIt(true);
    setJustSaid(true);
  }, []);

  // PM 02:53Z: a dead microphone outranks the reminder. While the amber "I can't
  // hear the call" line shows, the reminder steps aside (and so never drops it).
  // Slice 31 (#91): in calm a problem takes the status slot (the reminder steps aside). During
  // Be careful or STOP it is not drawn: the warning keeps its place (designer ruling).
  // Slice 37 Part B: "stopped" takes the same slot, and outranks a problem.
  const problemShowing = (!!shownProblem || !!stopped) && levelState.level === "ok";
  // Designer 4:02Z: the Say this first card shows while connecting; once starting failed, the
  // failed card takes the room (it fits 360x780 at 200% with the reminder gone).
  // Issue 466 (designer on issue 16): on a real call, until "I said it", it has the calm card's place;
  // a problem or the quiet card goes under it. Be careful and STOP replace it. No one is on a sample.
  const showReminder = !isDemo && !saidIt && levelState.level === "ok";
  // Slice 57 (issue 178): in calm, while quiet, the status card carries the quiet sentence
  // and the top line steps aside so it isn't on screen twice. Be careful and STOP keep theirs.
  const quietCard = levelState.level === "ok" && hearing === "quiet" && !problemShowing;
  // Slice 47 (review 52 F1/F2): Try again goes busy at once and the problem stays on screen
  // until the retry really succeeds: a good check, or the session open again. A failure or the
  // time limit re-enables it with the problem still up. A second press while busy does nothing.
  const problemNow: ListeningProblem = !shownProblem && !stopped
    ? null
    : stopped
      ? { kind: "stopped", reason: stopped, busy: restarting, onStartAgain: () => void startAgain() }
      : {
        kind: shownProblem!,
        busy: retrying,
        failed: shownProblem === "f" && retryFailed,
        onTryAgain: () => {
          if (retryingRef.current) return;
          retryingRef.current = true;
          setRetryFailed(false);
          setRetrying(true);
          const fromMic = shownProblem === "f";
          const fromCheck = !fromMic && problemSourceRef.current === "check";
          retryKindRef.current = fromMic ? "mic" : fromCheck ? "check" : "listen";
          retryTimerRef.current = setTimeout(() => endRetry(true), fromCheck ? CHECK_RETRY_LIMIT_MS : CONNECT_RETRY_LIMIT_MS);
          if (fromMic) {
            // Slice 48: a new microphone and a new session; f stays (busy) until both are up.
            void restartMicrophoneRef.current().then((result) => {
              if (result !== "superseded") endRetry(result === "failed");
            });
          } else if (fromCheck) {
            checkRef.current?.resume();
          } else {
            // A failed Start again stops the microphone, so Try again opens it again before connecting.
            // Leaving, or a later press, supersedes this open the same way Start again does.
            const mine = (connectRunRef.current += 1);
            // Issue 415: abort at the bump, before a new microphone opens. Waiting until
            // connect() leaves the old hold running while that microphone opens.
            connectAbortRef.current?.abort();
            listeningRef.current?.close();
            listeningRef.current = null;
            preloadEarlyAudioWorklet();
            void (async () => {
              if (!sourceRef.current) {
                try {
                  const demo = callRef.current?.demo === true;
                  const source = await openSource(scriptedRef.current, demo, fixtureName(window.location.search));
                  if (mine !== connectRunRef.current || savingRef.current) {
                    source.stop();
                    return;
                  }
                  adoptSource(source);
                } catch (error) {
                  if (mine !== connectRunRef.current || savingRef.current) return;
                  endRetry(true);
                  const kind = error instanceof AudioSourceError ? error.kind : "b";
                  router.replace(`/problem?kind=${kind}`);
                  return;
                }
              }
              if (mine !== connectRunRef.current || savingRef.current) return;
              const attempt = connect();
              const run = connectRunRef.current;
              // Issue 195: only the current attempt answers this press; a superseded one never fails it.
              void attempt.then((ok) => {
                if (run !== connectRunRef.current) return;
                if (!ok) {
                  const source = sourceRef.current;
                  source?.stop();
                  if (source && sourceRef.current === source) sourceRef.current = null;
                }
                endRetry(!ok);
              });
            })();
          }
        },
      };
  const listeningProblem = problemShowing ? problemNow : null;
  const helperName = helperRecordRef.current?.name?.trim() || helper?.name || t.summary.yourHelper;
  const helperCanEmail =
    !!helperRecordRef.current?.email?.trim() && EMAIL_PATTERN.test(helperRecordRef.current.email.trim());
  let stopEmail: StopEmailUi = { phase: "hidden" };
  const activeCall = callRef.current;
  if (activeCall?.demo === true && levelState.level === "stop") {
    // Issue 345: only the line changes; the card's colour and layout do not.
    // A sample never sends email (the send above refuses samples).
    const email = helperRecordRef.current?.email?.trim() ?? "";
    if (emailLive && email !== "" && EMAIL_PATTERN.test(email)) {
      stopEmail = { phase: "sample", helperName };
    } else if (!personSet) {
      stopEmail = { phase: "sampleNoPerson" };
    }
  } else if (!emailLive) {
    // Slice 35: the email is off. Nothing is sent; with no phone number, one line says what to do.
    if (helperRecordRef.current?.name?.trim() && !helper?.phone && levelState.level === "stop" && activeCall?.demo !== true) {
      stopEmail = { phase: "call", helperName };
    }
  } else if (helperCanEmail && levelState.level === "stop" && activeCall?.demo !== true) {
    if (stopEmailSending) stopEmail = { phase: "sending", helperName };
    else if (emailFields.helperEmailedAt) {
      stopEmail = { phase: "sent", helperName, emailedAt: emailFields.helperEmailedAt };
    } else if (emailFields.helperEmailNotConfirmed) {
      stopEmail = { phase: "notConfirmed", helperName };
    } else if (emailFields.helperEmailFailed) {
      stopEmail = { phase: "failed", helperName };
    }
  }
  const fitKey = [
    JSON.stringify([levelState.reasons, levelState.signs, levelState.onCard]),
    helper?.phone ?? "",
    showReminder,
    shownProblem ?? "",
    notHearing,
    problemShowing,
    // Slice 48 part 2 (review of PR 216): the card's busy/failed copy changes the fit, so re-fit.
    retrying,
    retryFailed,
    stopped ?? "",
    wakeTip,
    hearing,
    // Issue 281: live speech mounts and grows the rows, so it re-fits too.
    segments.map((s) => `${s.at}:${s.text}`).join("\n"),
    partial,
    stopEmail.phase,
    emailFields.helperEmailedAt ?? "",
    emailFields.helperEmailFailed ?? "",
    emailFields.helperEmailNotConfirmed ?? "",
    noteSaveFailed,
    helperCanEmail,
    cleared,
    connectPhase,
    connectSlow,
    connectRetrying,
  ].join("|");
  useLiveFit(rootRef, levelState.level, fitKey);

  const callStartIso = callRef.current?.startTime ?? new Date().toISOString();
  const elapsedNow = Math.max(0, Math.round((Date.now() - Date.parse(callStartIso)) / 1000));
  const allSegments: TranscriptSegment[] = partial
    ? [...segments, { at: elapsedNow, text: partial, live: true }]
    : segments;
  const highlightQuotes =
    levelState.level === "careful" ? [...levelState.reasons, ...levelState.signs.map((s) => s.reason)].map((r) => r.quote) : levelState.level === "stop" ? levelState.reasons.map((r) => r.quote) : [];

  // V4 meta line: "Sample call · Today, 10:30 AM" (sample) or "Today, 10:30 AM" (real call).
  // Computed on the client only (SSR is UTC; the person's local time would mismatch).
  const [metaDate, setMetaDate] = useState<string | null>(null);
  const metaStartIso = callRef.current?.startTime ?? "";
  useEffect(() => {
    const start = metaStartIso ? new Date(metaStartIso) : new Date();
    setMetaDate(`${dayHeading(start, new Date(), t)}, ${formatClockTime(start, localeOf(t))}`);
  }, [metaStartIso, t]);
  // V4-4 (issue 318): one soft buzz on entering STOP, where supported (Android). iPhone has
  // no vibrate API; that is accepted (G10). Guarded so StrictMode's double effect buzzes once.
  const buzzedRef = useRef(false);
  useEffect(() => {
    if (levelState.level === "stop") {
      if (!buzzedRef.current) {
        buzzedRef.current = true;
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(200);
      }
    } else {
      buzzedRef.current = false;
    }
  }, [levelState.level]);

  // V4-5: the countdown runs only while the page is visible (people hang up in the phone
  // app); it pauses while hidden and resumes on return.
  const [pageVisible, setPageVisible] = useState(true);
  useEffect(() => {
    const onVis = () => setPageVisible(!document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);
  // V4-5: the 5-second countdown ticks down to 0, then the summary opens.
  useEffect(() => {
    if (!afterCall || afterCall.held || afterCall.opening || afterCall.waiting || !pageVisible) return;
    if (afterCall.count <= 0) {
      setAfterCall((a) => (a ? { ...a, opening: true } : a));
      return;
    }
    const id = setTimeout(() => setAfterCall((a) => (a && !a.held ? { ...a, count: a.count - 1 } : a)), 1000);
    return () => clearTimeout(id);
  }, [afterCall, pageVisible]);
  // Opening the summary: brief "Opening your summary…", then navigate only once the save
  // has landed (a summary never opens on a half-saved call). Cancelled on unmount/change.
  useEffect(() => {
    if (!afterCall?.opening) return;
    let cancelled = false;
    void (async () => {
      await Promise.all([
        saveDoneRef.current ?? Promise.resolve(),
        new Promise((r) => setTimeout(r, 400)),
      ]);
      if (cancelled) return;
      listeningBarStore.set(null);
      // Issue 345: the sample's back arrow goes where the sample started.
      if (callRef.current?.demo === true) sampleEnded();
      router.push(afterCall.url);
    })();
    return () => {
      cancelled = true;
    };
  }, [afterCall, router]);

  // Issue 424: a warning is never off screen. The card and the notes can share one scroll, so
  // when the level changes to Be careful or STOP, or a problem card comes (issue 432), go back
  // to the top at once. Only then: a person who scrolls down again to read the notes is left alone.
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (levelState.level === "ok" && !problemShowing) return;
    for (const el of [bodyRef.current, rootRef.current, document.scrollingElement])
      el?.scrollTo({ top: 0, behavior: "instant" });
  }, [levelState.level, problemShowing]);

  // Issues 413 and 444, the designer's one rule: every word of the card, calm included, fits above the bar, or the words
  // scroll with the "More below" pill; the bar is un-pinned only where pinning leaves too few lines,
  // and never in calm: Stop stays on screen.
  const cardRef = useRef<HTMLDivElement>(null);
  const cardEndRef = useRef<HTMLSpanElement>(null);
  // Issue 382: the end of the connecting/problem card under a restored warning, for "More below".
  const connectEndRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const noBarRef = useRef<HTMLDivElement>(null);
  const afterBarRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = afterBarRef.current;
    if (!bar) return;
    const measure = () => fitActions(bar);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    const settings = new MutationObserver(measure);
    settings.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step", "data-contrast", "lang"] });
    document.fonts.addEventListener("loadingdone", measure);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      settings.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
      window.removeEventListener("resize", measure);
    };
  }, [!!afterCall, afterCall?.held, afterCall?.opening, t.listening.v4.after]);
  // Issue 382: while a restored warning is on screen (reconnecting or failed reconnect), the
  // card, its fit and "More below" work as when connected, so nothing jumps when it connects.
  const cardShown = cleared && (connectPhase === "connected" || restoredWarning) && !afterCall;
  // The live words, on every screen of a call but STOP.
  const liveShown = cardShown && levelState.level !== "stop";
  const cardName = problemShowing ? `problem-${listeningProblem?.kind}` : quietCard ? "problem-quiet" : showReminder ? "say-this" : levelState.level;
  const calmCard = cardName === "ok" || cardName === "say-this";
  const barFit = useBarFit({ layout: rootRef, scroller: bodyRef, words: cardRef, end: cardEndRef, bar: calmCard ? noBarRef : barRef, strip: liveShown, spareDate: levelState.level === "stop", prepareBar: fitActions }, [cardShown, cardName, showReminder, notHearing, bottomBar, liveShown, personSet, helper?.name, helper?.phone, saving, t.listening.advice.stop, afterStop]);
  const v4 = t.listening.v4;
  useWarningRoom(
    rootRef,
    {
      on: liveShown,
      level: levelState.level,
      card: cardName,
      words: {
        rowText: v4.cantHearNow, rowButton: t.problems.tryAgain, watchFor: v4.watchFor, rule: t.listening.hangUpRule, calm: v4.watchCalm,
        title: words.advice.careful.title, theySaid: words.advice.careful.theySaid, todo: words.advice.careful.todo.long,
      },
    },
    `${fitKey}|${barFit}|${levelState.notes.length}`,
  );
  useTallestReason(cardRef, levelState.level === "careful", cardReason(levelState)?.quote ?? "");

  if (!cleared) return null;

  const a = words.advice;
  const f = t.format;
  const metaLine = metaDate === null ? null : isDemo ? t.listening.v4.metaSample(metaDate) : t.listening.v4.metaCall(metaDate);
  // Issue 435: a call with no title of its own never says "Listening" while the app can't hear.
  // Issue 382: while reconnecting with a restored warning, the same title as the connected
  // screen ("Not listening"), so the card does not jump when it connects.
  const plainTitle = notHearing || restoredWarning ? t.listening.v4.notListening : words.listening;
  // Issue 379 (designer, 2026-12-26): in calm, "Checking…" until a check has answered in this
  // session; "Not checking" 20 seconds after the first words with no answer; then the tick.
  const calmSpace = levelState.level === "ok" && !problemShowing && !quietCard;
  const calmChip = calmSpace && checkAnswered;
  const checkingChip = calmSpace && !checkAnswered && !(wordsHeard && checkWaitOver);
  const notCheckingChip = calmSpace && !checkAnswered && wordsHeard && checkWaitOver;
  const stopChip = levelState.level === "stop";
  const connected = connectPhase === "connected";
  const connecting = connectPhase === "connecting";
  const connectFailed = connectPhase === "failed";
  return (
    <div
      className="listening"
      ref={rootRef}
      data-level={levelState.level}
      data-reminder="off"
      data-say-this={showReminder ? "on" : undefined}
      data-stacked={(showReminder && (problemShowing || quietCard)) || (notHearing && levelState.level === "careful") ? "on" : undefined}
      data-problem={problemShowing ? "on" : "off"}
      data-quiet-card={quietCard ? "on" : "off"}
      data-mic={micStopped ? "stopped" : "on"}
      data-stopped={stopped ? "on" : "off"}
      data-connecting={connecting ? "true" : undefined}
      data-connect-failed={connectFailed ? "true" : undefined}
      data-just-connected={justConnected ? "true" : undefined}
      data-testid="listening"
    >
      {/* Designer 18:51Z / V3: the Granola document header — serif title and one 17px
          hang-up line. The date and Notes chips are gone during a call (V3 hit list item 2).
          Designer 4:02Z: while connecting the title is "Getting ready to listen"; once
          connected it is the caller when known, else "Listening" (issue 282 audit item 2). */}
      {/* V4 call screen (issue 318): meta line, then a Literata title. The hang-up rule
          moves into the fixed warning space's calm tip card; "Say this first" is gone. */}
      <header className="listen-head" data-testid="listen-head">
        {metaLine !== null ? (
          <p className="v4-meta" data-testid="listen-meta">
            {metaLine}
          </p>
        ) : null}
        <h1 className="listen-title">
          {callEnded
            ? t.listening.v4.after.realTitle
            : isDemo
              ? plainTitle
              : connected || restoredWarning
                ? callRef.current?.title?.trim() || plainTitle
                : connectFailed && !connectRetrying
                  ? t.listening.v4.notListening
                  : words.connecting.title}
        </h1>
        {connecting && !isDemo && !restoredWarning ? (
          <p className="listen-tell-them" data-testid="connecting-tell-them">
            {words.connecting.tellThem}
          </p>
        ) : null}
      </header>
      {wakeTip ? (
        <p className="wake-tip" data-testid="wake-tip">
          {words.wakeTip}
        </p>
      ) : null}
      <div className="listening-body" data-listening-body ref={bodyRef}>
        {connected ? (
          <>
            <AdvicePanel
              state={levelState}
              problem={listeningProblem}
              notHearing={
                notHearing && problemNow
                  ? problemNow.kind === "stopped"
                    ? { busy: !!problemNow.busy, onTryAgain: problemNow.onStartAgain }
                    : { busy: !!problemNow.busy, onTryAgain: problemNow.onTryAgain }
                  : null
              }
              helper={helper}
              personSet={personSet}
              stopEmail={stopEmail}
              showReminder={showReminder}
              justSaid={justSaid}
              quiet={quietCard}
              onSaidIt={onSaidIt}
              onHungUp={() => void endListening(true)}
              onFalseAlarm={onFalseAlarm}
              saving={saving}
              after={afterCall}
              afterHangUp={afterStop}
              live={liveShown ? <LiveWords place="flow" segments={allSegments} muted={notHearing} /> : null}
              cardRef={cardRef}
              endRef={cardEndRef}
            />
            <div className="notes-placeholder" data-testid="notes-saved-hint">
              {words.notesSaved}
            </div>
            <p className="v4-said-label">{t.listening.v4.theySaid}</p>
            <NotesPanel
              state={levelState}
              segments={allSegments}
              quotes={highlightQuotes}
              voicesNote={words.notes.voicesNote}
              times={noteTimesRef.current}
              startedAt={callStartIso}
              saveFailed={noteSaveFailed}
              view="notes"
            />
          </>
        ) : (
          <>
          {/* Issue 382 (designer, 2026-12-26): a reload during Be careful or STOP shows the same
              warning card at once, before reconnecting, and it stays if the reconnect fails; the
              problem card waits under it. It leaves only through "I hung up", "This is a false
              alarm", or the person ending the call. */}
          {restoredWarning ? (
            <AdvicePanel
              state={levelState}
              problem={null}
              notHearing={null}
              helper={helper}
              personSet={personSet}
              stopEmail={stopEmail}
              showReminder={false}
              justSaid={justSaid}
              quiet={false}
              onSaidIt={onSaidIt}
              onHungUp={() => void endListening(true)}
              onFalseAlarm={onFalseAlarm}
              saving={saving}
              after={afterCall}
              afterHangUp={afterStop}
              live={liveShown ? <LiveWords place="flow" segments={allSegments} muted={notHearing} /> : null}
              cardRef={cardRef}
              endRef={cardEndRef}
              notesShown={false}
            />
          ) : null}
          {/* Designer 4:02Z: the connecting state in the notes area (same shell, so nothing
             jumps when it connects): five grey bars pulsing, "Connecting…" and the hint, then
             the failed card after 15 s or any error. Never claims to hear the call. */}
          <section
            className="notes listen-connect-area"
            data-notes
            aria-label={words.notes.label}
            data-testid="listen-connect-area"
          >
            {connecting ? (
              <div
                className="listen-connect"
                role="status"
                aria-live="polite"
                aria-busy="true"
                data-testid="listen-connecting"
              >
                <ConnectBars className="listen-connect-bars" testId="connecting-bars" />
                <p className="listen-connect-line">{words.connecting.line}</p>
                <p className="listen-connect-hint" data-testid="connecting-hint">
                  {connectSlow ? words.connecting.slow : words.connecting.hint}
                </p>
              </div>
            ) : (
              /* Item 9 (board Missing-D frame 12): white card with a 2px ink edge; Try again is
                 full width below the card and Go back is an outline pill under it. */
              <div className="listen-connect-failed-wrap">
                <div className="listen-connect-failed problem-card" data-testid="listen-connect-failed">
                  <h2 className="problem-title">
                    <span>{micStopped ? t.problems.f.title : words.connecting.failedTitle}</span>
                  </h2>
                  <p className="problem-text">{micStopped ? t.problems.f.text : words.connecting.failedText}</p>
                </div>
                <button
                  ref={retryButtonRef}
                  type="button"
                  className="connect-try-again"
                  onClick={() => void retryConnect()}
                  disabled={connectRetrying}
                  aria-busy={connectRetrying ? "true" : undefined}
                  data-testid="connect-try-again"
                >
                  {connectRetrying ? words.connecting.tryingAgain : words.connecting.tryAgain}
                </button>
                {/* Designer on PR 529: Close in the failed bar is the way out. Go back stays only
                    where that Close is not shown, including a failed reconnect under a warning. */}
                {connectFailed && !connectRetrying && !restoredWarning ? null : (
                  <button type="button" className="connect-go-back" onClick={goBack} data-testid="connect-go-back">
                    {words.connecting.goBack}
                  </button>
                )}
              </div>
            )}
            {/* The notes box can shrink and clip its end; this line is the real end More below watches. */}
            <span ref={connectEndRef} className="v4-card-end" aria-hidden="true" />
          </section>
          </>
        )}
        {justConnected ? (
          <div className="listen-connect-leaving" aria-hidden="true" data-testid="listen-connect-leaving">
            <ConnectBars className="listen-connect-bars is-connected" />
          </div>
        ) : null}
      </div>
      {cardShown && (levelState.level !== "stop" || restoredWarning || barFit !== "fits") ? (
        <div className="listen-more" data-for={cardName} data-row={levelState.level !== "ok" && notHearing ? "on" : undefined}>
          {restoredWarning ? (
            /* Issue 382: under a restored warning the connecting/problem card is the last thing
               in the body; "More below" points at its end. */
            <MoreBelow key={`${cardName}-restored`} target={connectEndRef} scroller={bodyRef} />
          ) : levelState.level !== "stop" ? (
            <CardBelow key={`${cardName}-${notHearing}`} scroller={bodyRef} end={cardEndRef} bar={barFit === "unpinned" ? barRef : undefined} />
          ) : barFit === "pinned" ? (
            <MoreBelow key={`${cardName}-${notHearing}`} target={cardEndRef} scroller={bodyRef} />
          ) : (
            <MoreBelow key={`${cardName}-page`} target={barRef} />
          )}
        </div>
      ) : null}
      {/* Owner (issues 250, 465): the words as they are spoken, above the bottom bar. */}
      {liveShown ? <LiveWords place="bar" segments={allSegments} muted={notHearing} /> : null}
      {/* Bottom bar: on tall screens, the quiet thumb bar with status chip, timer and black
          pill Stop (phone: fixed 88px top hairline; laptop: floating white pill). After a failed
          connect the bar stays at every height: Not listening and Close, or Connecting and Cancel
          while Try again runs. */}
      {/* Issue 382: with a restored warning the warning's own bar shows while reconnecting and
          after a failed reconnect (STOP: I hung up + Call Sarah; Be careful: the status bar with
          Stop), the same as when connected. */}
      {(restoredWarning ? stopChip || bottomBar : connectFailed || bottomBar || (connected && stopChip) || afterCall || afterStop) ? (
        connected || restoredWarning ? (
          afterStop ? (
            /* Designer, PR 507: after-call STOP. See the summary, then Call. No automatic move. */
            <div
              key="after-stop-bar"
              ref={barRef}
              className="listen-bar v4-stop-bar"
              data-testid="listen-bar"
              data-after-hangup={personSet && helper?.phone ? "helper" : "trust"}
            >
              {personSet && helper?.phone ? (
                <>
                  <button
                    type="button"
                    className="v4-bar-secondary"
                    data-testid="after-see"
                    onClick={openAfterStopSummary}
                  >
                    <span className="v4-action-label">{t.listening.v4.after.seeSummary}</span>
                  </button>
                  <a
                    className="v4-bar-primary"
                    href={`tel:${helper.phone.replace(/[^+\d]/g, "")}`}
                    data-testid="stop-call"
                  >
                    <span className="v4-action-label">{a.stop.call.short}<span className="v4-stop-call-name">{splitFirstName(helper.name).first}</span></span>
                  </a>
                </>
              ) : (
                <>
                  <span className="v4-after-stop-trust" data-testid="stop-call-trust">{a.stop.callSomeone}</span>
                  <button
                    type="button"
                    className="v4-bar-secondary v4-bar-hug"
                    data-testid="after-see"
                    onClick={openAfterStopSummary}
                  >
                    <span className="v4-action-label">{t.listening.v4.after.seeSummary}</span>
                  </button>
                </>
              )}
            </div>
          ) : afterCall ? (
            /* V4-5: after the call: Stay here (outline) + Open now (olive); held: See the summary. */
            <div key="after-bar" ref={afterBarRef} className="listen-bar v4-after-bar" data-testid="listen-bar">
              {afterCall.waiting ? null : afterCall.held || afterCall.opening ? (
                <button
                  key="after-see"
                  type="button"
                  className="v4-bar-primary"
                  onClick={() => setAfterCall((a) => (a ? { ...a, opening: true } : a))}
                  disabled={afterCall.opening}
                  data-testid="after-see"
                >
                  <span className="v4-action-label">{t.listening.v4.after.seeSummary}</span>
                </button>
              ) : (
                <>
                  <button
                    key="after-stay"
                    type="button"
                    className="v4-bar-outline"
                    onClick={() => {
                      // N11: ignore the second tap of a double tap on I hung up (600ms window).
                      if (Date.now() - afterShownAtRef.current < 600) return;
                      setAfterCall((a) => (a ? { ...a, held: true } : a));
                    }}
                    data-testid="after-stay"
                  >
                    <span className="v4-action-label">{t.listening.v4.after.stayHere}</span>
                  </button>
                  <button
                    key="after-open"
                    type="button"
                    className="v4-bar-primary"
                    onClick={() => setAfterCall((a) => (a ? { ...a, opening: true } : a))}
                    data-testid="after-open"
                  >
                    <span className="v4-action-label">{t.listening.v4.after.openNow}</span>
                  </button>
                </>
              )}
            </div>
          ) : stopChip ? (
            /* V4-4: on STOP the bottom bar swaps Stop for I hung up (olive) and Call <name>
               (outline), half width each; with no trusted person set I hung up goes full width. */
            <div key="stop-bar" ref={barRef} className="listen-bar v4-stop-bar" data-testid="listen-bar">
              <button
                key="i-hung-up"
                type="button"
                className="v4-bar-primary"
                onClick={() => void endListening(true)}
                disabled={saving}
                data-testid="i-hung-up"
              >
                <span className="v4-action-label">{saving ? a.stop.saving : a.stop.hungUp}</span>
              </button>
              {personSet && helper?.phone ? (
                <a
                  className="v4-bar-outline"
                  href={`tel:${helper.phone.replace(/[^+\d]/g, "")}`}
                  data-testid="stop-call"
                >
                  <span className="v4-action-label">{a.stop.call.short}<span className="v4-stop-call-name">{splitFirstName(helper.name).first}</span></span>
                </a>
              ) : null}
            </div>
          ) : (
          <div ref={barRef} className="listen-bar" data-testid="listen-bar">
            {calmChip ? (
              <span className="bar-status" data-testid="bar-status">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                  <path d="M5 12l5 5 9-10" />
                </svg>
                {a.calm.title.short}
              </span>
            ) : checkingChip ? (
              <span className="bar-status bar-status-checking" data-testid="bar-status">
                {t.listening.v4.checking}
              </span>
            ) : notCheckingChip ? (
              <span className="bar-status bar-status-off" data-testid="bar-status">
                <NotHearingMark className="bar-status-mark" />
                {t.listening.v4.notChecking}
              </span>
            ) : stopChip ? (
              <span className="bar-status bar-status-stop" data-testid="bar-status">
                <span aria-hidden="true">●</span>
                {t.myCalls.verdict.stop}
              </span>
            ) : problemShowing ? (
              <span className="bar-status bar-status-off" data-testid="bar-status">
                <NotHearingMark className="bar-status-mark" />
                {notHearing ? t.listening.v4.notListening : t.listening.v4.notChecking}
              </span>
            ) : levelState.level === "careful" ? (
              <span className="bar-status bar-status-careful" data-testid="bar-status">
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                  <path d="M12 2.5l10.5 18.5H1.5z" fill="currentColor" />
                  <path d="M12 9.5v5" style={{ stroke: "var(--color-careful-card)" }} strokeWidth="2.6" strokeLinecap="round" />
                  <circle cx="12" cy="17.6" r="1.4" style={{ fill: "var(--color-careful-card)" }} />
                </svg>
                {a.careful.title}
              </span>
            ) : null}
            <V4Timer />
            <button
              type="button"
              className={`stop-bottom${levelState.level === "ok" && !problemShowing ? " stop-bottom-secondary" : ""}`}
              onClick={() => void endListening(false)}
              disabled={saving}
              data-testid="stop-listening"
            >
              <span className="v4-stop-mark" aria-hidden="true" />
              {saving ? t.topBar.saving : words.stopButton}
            </button>
          </div>
          )
        ) : connectFailed && !connectRetrying ? (
          /* Issue 492: after a failed connect, Not listening and Close. The card keeps Try again. */
          <div className="listen-bar listen-bar-failed" data-testid="listen-bar">
            <span className="bar-status bar-status-off" data-testid="bar-status">
              <NotHearingMark className="bar-status-mark" />
              {t.listening.v4.notListening}
            </span>
            <button
              type="button"
              className="v4-bar-secondary v4-bar-hug"
              onClick={goBack}
              data-testid="connect-close"
            >
              {words.connecting.close}
            </button>
          </div>
        ) : (
          /* Designer 4:02Z: bottom bar while connecting: "Connecting…" left, secondary Cancel pill
             in the Stop button's place; no timer yet. Try again uses this same bar. */
          <div className="listen-bar listen-bar-connecting" data-testid="listen-bar">
            <span className="listen-connect-label" data-testid="connecting-bar-label">
              {words.connecting.line}
            </span>
            <button
              ref={cancelRef}
              type="button"
              className="stop-bottom connect-cancel stop-bottom-secondary"
              onClick={goBack}
              data-testid="cancel-connecting"
            >
              {words.connecting.cancel}
            </button>
          </div>
        )
      ) : null}
    </div>
  );
}