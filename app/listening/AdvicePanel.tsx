"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Card } from "@/components/v5/Card";
import { NotHearingMark } from "@/components/NotHearingMark";
import { HelperEmailStatus } from "@/components/HelperEmailStatus";
import { stopEmailedLine } from "@/lib/helper-email/display";
import { cardReason, type LevelState } from "@/lib/listening/level";
import { earlyEndCopy, startRefusalCopy } from "@/lib/listening/start-refusal-copy";
import type { StartRefusal } from "@/lib/transcription/server-client";
import { problemsCopy, type ListeningProblemKind } from "@/lib/listening/problems";
import { en } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/react";
import { HelpSheet } from "./HelpSheet";

// The words are in lib/i18n/en.ts (listening.advice); these names stay for the code that uses them.
export const RECORDING_LINE = en.listening.advice.recordingLine;
export const RECORDING_LINE_FALLBACK = en.listening.advice.recordingLineShort;

export type HelperLine = { name: string; phone: string } | null;

export type StopEmailUi =
  | { phase: "hidden" }
  | { phase: "sending"; helperName: string }
  | { phase: "sent"; helperName: string; emailedAt: string }
  | { phase: "failed"; helperName: string }
  /** Slice 35: the email is off and the helper has no phone number: "Please call Sarah." */
  | { phase: "call"; helperName: string }
  /** Issue 345: a sample at STOP with email on and a valid address: "On a real call, I'd email Sarah now." */
  | { phase: "sample"; helperName: string }
  /** Issue 345: a sample at STOP with no person saved: the reminder, in place of "Call someone you trust." */
  | { phase: "sampleNoPerson" }
  /** Issue 328 PR (2): the server refused because the helper said no: "Sarah asked not to get emails, so I didn't email them." */
  | { phase: "notConfirmed"; helperName: string };

/** Slice 31 (#91): a problem while listening (packet §4.8 c or d), shown in the status slot. */
/**
 * Slice 47: `busy` while a "Try again" runs. The button is disabled with aria-busy, keeps its
 * words and size, and the card stays until the retry really succeeds.
 */
/** Slice 48 (issue 144): f, the phone cut the microphone off, follows the same rules as c and d. */
export type ListeningProblem =
  | { kind: ListeningProblemKind; onTryAgain: () => void; busy?: boolean; failed?: boolean; refusal?: StartRefusal; refusalRestart?: boolean; practice?: boolean }
  /** Slice 37 Part B (B3): listening stopped itself; the same slot, never "Something went wrong". */
  | { kind: "stopped"; reason: "max" | "quiet" | "closed"; busy: boolean; onStartAgain: () => void }
  | null;

export type AfterCallUi = { warning: boolean; hungUp: boolean; count: number; held: boolean; opening: boolean; waiting?: boolean };

type Recovery = { busy: boolean; onTryAgain: () => void; refusal?: StartRefusal; refusalRestart?: boolean; practice?: boolean };

type Props = {
  state: LevelState;
  problem: ListeningProblem;
  notHearing: Recovery | null;
  warningQuiet: boolean;
  checkRecovery: Recovery | null;
  personSet: boolean;
  stopEmail: StopEmailUi;
  showReminder: boolean;
  justSaid: boolean;
  quiet: boolean;
  checking: boolean;
  notChecking: boolean;
  onFalseAlarm: () => void;
  saving: boolean;
  after: AfterCallUi | null;
  afterHangUp: boolean;
  pendingExit?: string | null;
  stopActions?: ReactNode;
  lateTrust?: boolean;
  lateSummary?: ReactNode;
};

function SayThis() {
  const t = useT();
  const a = t.listening.advice;
  const [spoken, setSpoken] = useState("");
  const line = `${a.sayThisFirst}${a.recordingLine}`;
  useEffect(() => {
    const id = setTimeout(() => setSpoken(line), 300);
    return () => clearTimeout(id);
  }, [line]);
  return (
    <>
      <p className="visually-hidden" aria-live="polite" data-testid="say-this-spoken">{spoken}</p>
      <Card tone="plain" aria-live="off" data-testid="recording-reminder">
        <h2 tabIndex={-1}>{t.listening.v5.sayThis}</h2>
        <p><strong>{t.format.quote(a.recordingLine)}</strong></p>
        <p className="v5-call-small">{t.welcome.sayThisNote}</p>
      </Card>
    </>
  );
}

function ProblemCard({ problem }: { problem: NonNullable<ListeningProblem> }) {
  const t = useT();
  const lang = useLang();
  if (problem.kind === "stopped") {
    const words = t.listening.sessionStopped;
    return (
      <Card tone="plain" data-testid="session-stopped" data-reason={problem.reason}>
        <h2 tabIndex={-1}>{words.title}</h2>
        <p>{problem.reason === "quiet" ? words.quiet : problem.reason === "closed" && lang === "en" ? earlyEndCopy : words.max}</p>
        {problem.reason !== "quiet" && <p className="v5-call-small">{words.trust}</p>}
      </Card>
    );
  }
  const copy = problem.refusal ? startRefusalCopy(problem.refusal, !!problem.refusalRestart, !!problem.practice) : problemsCopy(t)[problem.kind];
  return (
    <Card tone="plain" data-testid={`problem-${problem.kind}`}>
      <h2 tabIndex={-1}>{copy.title}</h2>
      <p>{problem.kind === "f" && problem.failed ? t.problems.retryFailed : copy.text}</p>
    </Card>
  );
}

function Careful({ state }: { state: LevelState }) {
  const t = useT();
  const c = t.listening.advice.careful;
  const reason = cardReason(state);
  return (
    <Card tone="careful" data-testid="status-careful" data-status-block>
      <h2 className="v4-careful-head" tabIndex={-1}>{c.title}</h2>
      <p>{c.todo.long}</p>
      {reason && <div className="reason" data-testid="reason">
        {reason.quote && <p className="reason-quote">{c.theySaid}<strong>{t.format.quote(reason.quote)}</strong></p>}
        <p className="reason-why">{reason.why}</p>
      </div>}
    </Card>
  );
}

function Stop({ state, personSet, stopEmail, onFalseAlarm, saving, afterHangUp, stopActions, lateTrust, lateSummary }: Props) {
  const t = useT();
  const s = t.listening.advice.stop;
  const e = t.helperEmail;
  const reason = state.reasons[0];
  return (
    <Card tone="stop" data-status-block data-testid="status-stop">
      <h2 className="v4-stop-head" tabIndex={-1}>
        <span className="v5-stop-word stop-word">{t.listening.v4.stop.word}</span>
        <span className="v5-stop-hangup stop-line">{afterHangUp ? s.noCallBack : s.hangUp.long}</span>
      </h2>
      <p data-testid="stop-why">{reason?.why || s.codes.long}</p>
      {lateTrust && <p data-testid="stop-call-trust">{s.callSomeone}</p>}
      {reason?.quote && <p data-testid="stop-quote">{t.listening.advice.careful.theySaid}{t.format.quote(reason.quote)}</p>}
      {stopActions}
      {!personSet && !afterHangUp && <p data-testid="stop-call-trust">{stopEmail.phase === "sampleNoPerson" ? e.sampleNoPerson : s.callSomeone}</p>}
      {stopEmail.phase === "sending" && <p data-testid="stop-email-status">{e.emailing(stopEmail.helperName)}</p>}
      {stopEmail.phase === "sent" && <HelperEmailStatus className="v5-stop-email" testId="stop-email-status">{stopEmailedLine(stopEmail.helperName, stopEmail.emailedAt, t)}</HelperEmailStatus>}
      {stopEmail.phase === "sample" && <HelperEmailStatus className="v5-stop-email" testId="stop-email-status">{e.sampleEmail(stopEmail.helperName)}</HelperEmailStatus>}
      {stopEmail.phase === "call" && <p data-testid="stop-call-helper">{e.pleaseCall(stopEmail.helperName)}</p>}
      {stopEmail.phase === "failed" && <p data-testid="stop-email-status">{e.stopFailed(stopEmail.helperName)}</p>}
      {stopEmail.phase === "notConfirmed" && <p data-testid="stop-email-status">{e.notConfirmed(stopEmail.helperName)}</p>}
      <button type="button" className="v5-call-link v5-stop-link" onClick={saving ? undefined : onFalseAlarm} aria-disabled={saving || undefined} data-call-action="false-alarm" data-testid="false-alarm">{s.falseAlarm}</button>
      {lateSummary}
    </Card>
  );
}

function AfterCard({ after, pendingExit }: { after: AfterCallUi; pendingExit?: string | null }) {
  const t = useT();
  const a = t.listening.v4.after;
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headRef.current?.focus(); }, []);
  return (
    <Card tone="plain" data-testid="after-card">
      <h2 ref={headRef} tabIndex={-1} data-testid="after-title">{after.warning && after.hungUp ? a.wellDone : a.stoppedTitle}</h2>
      <p className={pendingExit ? undefined : "visually-hidden"} role="status" aria-live="polite" data-testid="after-exit-status">{pendingExit ? pendingExit === "/help" ? t.listening.v5.exitHelp : t.listening.v5.exitCalls : ""}</p>
      <p data-testid={after.waiting ? "after-waiting" : undefined}>{a.stillBelow}</p>
      {after.waiting ? null : after.held ? (
        <div className="v5-after-status" data-testid="after-held" role="status"><p><strong>{a.waitTitle}</strong></p><p>{a.waitLine}</p></div>
      ) : after.opening ? (
        <div className="v5-after-status" data-testid="after-opening"><p role="status"><strong>{a.opening}</strong></p><p>{a.openingLine}</p></div>
      ) : after.count > 0 && (
        <>
          <span className="visually-hidden" role="status">{a.countdown(5)}</span>
          <p aria-hidden="true" data-testid="after-count">{a.countdown(after.count)}</p>
        </>
      )}
    </Card>
  );
}

export function AdvicePanel(props: Props) {
  const t = useT();
  const level = props.state.level;
  const [helpOpen, setHelpOpen] = useState(false);
  const helpTriggerRef = useRef<HTMLButtonElement>(null);
  const recovery = !props.after && !props.afterHangUp && level !== "ok" ? props.notHearing : null;
  const showRecoveryRow = !props.after && !props.afterHangUp && level !== "ok" && (recovery !== null || props.warningQuiet);
  const previousLevel = useRef(level);
  const cardHeading = () => document.querySelector<HTMLElement>('[data-testid="warning-space"] h2');
  const showHelp = !props.after && !props.afterHangUp && (props.quiet || showRecoveryRow);
  useLayoutEffect(() => {
    const warningChanged = previousLevel.current !== level;
    previousLevel.current = level;
    if (helpOpen && (warningChanged || !showHelp)) {
      setHelpOpen(false);
      cardHeading()?.focus({ preventScroll: true });
    }
  }, [helpOpen, level, showHelp]);
  const closeHelp = () => {
    setHelpOpen(false);
    (helpTriggerRef.current ?? cardHeading())?.focus({ preventScroll: true });
  };
  return (
    <section className={`advice advice-${level}`} data-advice aria-label={t.listening.advice.label} aria-live="polite" data-testid="advice">
      <div className="v5-warning-space" data-testid="warning-space">
        {props.after ? <AfterCard after={props.after} pendingExit={props.pendingExit} /> : level === "careful" ? <Careful state={props.state} /> : level === "stop" ? <Stop {...props} /> : props.problem ? <ProblemCard problem={props.problem} /> : props.quiet ? (
          <Card tone="plain" data-testid="status-quiet">
            <h2 tabIndex={-1}>{t.listening.quietCard.title}</h2>
            <p>{t.listening.v5.quietFix} {t.listening.quietCard.why}</p>
            <button type="button" className="v5-call-link" ref={helpTriggerRef} data-testid="quiet-more-help" onClick={() => setHelpOpen(true)}>{t.help.moreHelp}</button>
          </Card>
        ) : props.showReminder ? <SayThis /> : (
          <Card tone="plain" tabIndex={-1} aria-live={props.justSaid ? "off" : undefined} data-testid="tip-card">
            <h2 tabIndex={-1}>{props.notChecking ? t.listening.v4.notChecking : props.checking ? t.listening.v4.checking : t.listening.v5.calmTitle}</h2>
            <p>{t.listening.v5.calmRule}</p>
          </Card>
        )}
      </div>
      {showRecoveryRow && <div className="v5-recovery-row" data-testid="not-hearing" aria-live="off">
        <div className="v5-recovery-label"><NotHearingMark className="v5-recovery-mark" /><strong>{t.listening.quietCard.title}</strong></div>
        <div className="v5-recovery-links">
        {recovery && <button type="button" className="v5-call-link" data-testid="not-hearing-try-again" aria-busy={recovery.busy || undefined} aria-disabled={recovery.busy || undefined} onClick={recovery.busy ? undefined : recovery.onTryAgain}>{recovery.busy ? t.problems.tryingAgain : t.problems.tryAgain}</button>}
        <button type="button" className="v5-call-link" ref={helpTriggerRef} data-testid="not-hearing-help" onClick={() => setHelpOpen(true)}>{t.listening.v5.whatToDo}</button>
        </div>
      </div>}
      {props.checkRecovery && !props.after && !props.afterHangUp && level !== "ok" && <div className="v5-recovery-row" data-testid="not-checking-row" aria-live="off">
        <div className="v5-recovery-label"><NotHearingMark className="v5-recovery-mark" /><strong>{t.listening.v5.checkStopped}</strong></div>
        <p>{t.listening.v5.checkStoppedLine}</p>
        <button type="button" className="v5-call-link" data-testid="not-checking-try-again" aria-busy={props.checkRecovery.busy || undefined} aria-disabled={props.checkRecovery.busy || undefined} onClick={props.checkRecovery.busy ? undefined : props.checkRecovery.onTryAgain}>{props.checkRecovery.busy ? t.problems.tryingAgain : t.problems.tryAgain}</button>
      </div>}
      {showHelp && helpOpen && <HelpSheet onClose={closeHelp} recovery={recovery ?? undefined} />}
    </section>
  );
}
