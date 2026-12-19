"use client";

import { useEffect, useId, useRef } from "react";
import { HelperEmailStatus } from "@/components/HelperEmailStatus";
import { stopEmailedLine } from "@/lib/helper-email/display";
import { splitFirstName } from "@/lib/listening/first-name";
import type { Level, LevelState } from "@/lib/listening/level";
import { problemsCopy, type ListeningProblemKind } from "@/lib/listening/problems";
import { en } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { ActionIcon } from "@/components/ActionIcon";

// The Advice panel (packet §0 rules 1, 5, 6; §4.4–§4.6), ported from
// design/mockups. The pinned status block never scrolls; the calm reference
// card scrolls in its own box. Drop steps are classes on the screen root,
// applied live by useLiveFit; short wording at 175% and 200% and the "Why"
// line (landscape, normal text) are CSS.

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
  | { phase: "call"; helperName: string };

/** Slice 31 (#91): a problem while listening (packet §4.8 c or d), shown in the status slot. */
/**
 * Slice 47: `busy` while a "Try again" runs. The button is disabled with aria-busy, keeps its
 * words and size, and the card stays until the retry really succeeds.
 */
/** Slice 48 (issue 144): f, the phone cut the microphone off, follows the same rules as c and d. */
export type ListeningProblem =
  | { kind: ListeningProblemKind; onTryAgain: () => void; busy?: boolean; failed?: boolean }
  /** Slice 37 Part B (B3): listening stopped itself; the same slot, never "Something went wrong". */
  | { kind: "stopped"; reason: "max" | "quiet" | "closed"; busy: boolean; onStartAgain: () => void }
  | null;

type Props = {
  state: LevelState;
  /** Drawn only in calm (designer: during Be careful or STOP the warning keeps its place). */
  problem: ListeningProblem;
  helper: HelperLine;
  /** Warm boards (issue 236, designer ruling): STOP says "Call someone you trust." until a person is set. */
  personSet: boolean;
  stopEmail: StopEmailUi;
  showReminder: boolean;
  /**
   * Slice 57 (issue 178): calm, no problem, and no sound for 10 s. The card must not say
   * "No warning signs" while the app can't hear the call; it shows the designer's quiet card.
   */
  quiet: boolean;
  onSaidIt: () => void;
  onHungUp: () => void;
  onFalseAlarm: () => void;
  saving: boolean;
};

function CheckMark() {
  return (
    <svg className="status-check" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function Octagon() {
  return (
    <svg className="stop-octagon" width="40" height="40" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z" fill="currentColor" />
      <path d="M7.5 12h9" style={{ stroke: "var(--color-stop-mark)" }} strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

/** Slice 36 (#86, design/fixes/careful.py): the warning triangle before "Be careful". */
function CarefulIcon() {
  return (
    <svg className="careful-icon" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2.5l10.5 18.5H1.5z" style={{ fill: "var(--color-careful-text)" }} />
      <path d="M12 9.5v5" style={{ stroke: "var(--color-careful-bg)" }} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="12" cy="17.6" r="1.4" style={{ fill: "var(--color-careful-bg)" }} />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg className="problem-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 7v6" strokeLinecap="round" />
      <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
    </svg>
  );
}

/**
 * Slice 31 (#91, boards design/fixes/*Problem*): the problem takes the status card's place.
 * The title and "Try again" never go; the text's first sentence goes as a fit step.
 */
function ProblemCard({ problem }: { problem: Extract<NonNullable<ListeningProblem>, { kind: "c" | "d" | "f" }> }) {
  const t = useT();
  const copy = problemsCopy(t)[problem.kind];
  const busy = problem.busy === true;
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const wasBusy = useRef(false);
  useEffect(() => {
    // Slice 47 (review 52 F1): a retry that failed gives focus back to Try again (a disabled
    // button loses it), unless the person has moved on to something else.
    if (wasBusy.current && !busy) {
      const active = document.activeElement;
      if (!active || active === document.body || active === buttonRef.current) buttonRef.current?.focus();
    }
    wasBusy.current = busy;
  }, [busy]);
  return (
    <div className="problem-card" data-testid={`problem-${problem.kind}`}>
      <h2 className="problem-title">
        <AlertIcon />
        <span>{copy.title}</span>
      </h2>
      <p className="problem-text">
        {problem.kind === "f" ? (
          // Slice 48: the short form is not true for f, so f's text has none (lib/listening/fit.ts).
          // Designer review of PR 216: after a failed Try again the card says so.
          problem.failed ? t.problems.retryFailed : copy.text
        ) : (
          <>
            <span className="problem-text-long">{copy.text}</span>
            <span className="problem-text-short">{t.problems.textShort}</span>
          </>
        )}
      </p>
      <button
        ref={buttonRef}
        type="button"
        className="button button-primary problem-try-again"
        onClick={busy ? undefined : problem.onTryAgain}
        disabled={busy}
        aria-busy={busy ? "true" : undefined}
        data-testid="listening-try-again"
      >
        {problem.kind === "f" && busy ? t.problems.tryingAgain : t.problems.tryAgain}
      </button>
    </div>
  );
}

/**
 * Slice 37 Part B (B3): listening stopped itself (45 minutes, 10 quiet minutes, or the session
 * closed). The problem card's place and fit steps; no alert icon (nothing went wrong). "Start
 * again" stays busy (disabled, aria-busy, same words and size) until the new session is open.
 */
function StoppedCard({ stopped }: { stopped: Extract<NonNullable<ListeningProblem>, { kind: "stopped" }> }) {
  const t = useT().listening.sessionStopped;
  return (
    <div className="problem-card" data-testid="session-stopped" data-reason={stopped.reason}>
      <h2 className="problem-title">{t.title}</h2>
      <p className="problem-text">{stopped.reason === "quiet" ? t.quiet : t.max}</p>
      <button
        type="button"
        className="button button-primary problem-try-again"
        onClick={stopped.onStartAgain}
        disabled={stopped.busy}
        aria-busy={stopped.busy}
        data-testid="start-again"
      >
        {t.startAgain}
      </button>
    </div>
  );
}

function Calm({
  showReminder,
  onSaidIt,
  problem,
  quiet,
}: {
  showReminder: boolean;
  onSaidIt: () => void;
  problem: ListeningProblem;
  quiet: boolean;
}) {
  const askTitleId = useId();
  const a = useT().listening.advice;
  const f = useT().format;
  const q = useT().listening.quietCard;
  return (
    <>
      <div className="status-block" data-status-block>
        {problem?.kind === "stopped" ? <StoppedCard stopped={problem} /> : problem ? <ProblemCard problem={problem} /> : null}
        {!problem && showReminder ? (
          // #16 (PM decision D4): calm only; hidden when the level rises; back
          // after a false alarm unless "I said it" was pressed.
          <div className="reminder" data-testid="recording-reminder">
            <p className="reminder-line">
              <span className="reminder-long">
                {a.sayThis}
                {f.quote(a.recordingLine)}
              </span>
              <span className="reminder-short">{f.quote(a.recordingLineShort)}</span>
            </p>
            <button type="button" className="text-button reminder-button" onClick={onSaidIt}>
              <ActionIcon name="check" />
              {a.saidIt}
            </button>
          </div>
        ) : null}
        {!problem && quiet ? (
          // Slice 57 (issue 178, designer ruling): the problem card's neutral look; no green,
          // no amber, no tick while the app can't hear the call.
          <div className="problem-card status-quiet" data-testid="status-quiet">
            <h2 className="problem-title">{q.title}</h2>
            <p className="status-quiet-text">
              <span className="status-quiet-fix">{q.fix}</span> <span className="status-quiet-why">{q.why}</span>
            </p>
          </div>
        ) : null}
        {problem || quiet ? null : (
        <div className="status-card status-card-ok" data-testid="status-ok">
          {/* Slice 25 (issue 104): each warning card's title is a heading, so heading
              navigation reaches the warning; same words, no visible change. */}
          <h2 className="status-title status-title-row">
            <CheckMark />
            <span>
              <span className="wording-long">{a.calm.title.long}</span>
              <span className="wording-short">{a.calm.title.short}</span>
            </span>
          </h2>
          <p className="status-line calm-line">{a.calm.line}</p>
        </div>
        )}
      </div>
      {/* Slice 25 (issue 104, PM ruling 23:24Z): the card is named by the title it shows
          (hidden on phones, where it is still the name); no new words, no visual change. */}
      <div className="reference-card" tabIndex={0} role="group" aria-labelledby={askTitleId} data-testid="reference-card">
        <p className="reference-phone">
          <b>{a.reference.phone.bold}</b>
          {a.reference.phone.after}
        </p>
        <div className="reference-wide">
          <p className="ask-title" id={askTitleId}>
            {a.reference.title}
          </p>
          <ul className="ask-list">
            {a.reference.list.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}

function Careful({ state }: { state: LevelState }) {
  const c = useT().listening.advice.careful;
  const f = useT().format;
  return (
    <div className="status-block" data-status-block>
      {/* Slice 36 (#86, boards design/fixes/*Careful*): what they said sits in a white box
          inside the card, after "Something in this call…". */}
      <div className="status-card status-card-careful" data-testid="status-careful">
        <h2 className="status-title careful-title">
          <CarefulIcon />
          {c.title}
        </h2>
        <p className="status-line careful-line">{c.line}</p>
        {state.reasons.length ? (
          <div className="reason" data-testid="reason">
            {state.reasons.map((r, i) => (
              <div key={i} className="reason-item">
                <p className="reason-quote">
                  {c.theySaid}
                  <b>{f.quote(r.quote)}</b>
                </p>
                <p className="reason-why">{r.why}</p>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <p className="what-to-do">
        <span className="todo-long">{c.todo.long}</span>
        <span className="todo-short">{c.todo.short}</span>
      </p>
    </div>
  );
}

/**
 * Slice 26 review (designer): with a long name the last fit step keeps only the
 * first word ("Call Grandma:"); the rest is a span the step hides.
 */
function HelperName({ name }: { name: string }) {
  // Slice 63 (issue 119): a leading title keeps the next word ("Call Dr. Anne-Marie:").
  const { first, rest } = splitFirstName(name);
  return (
    <>
      {first}
      {rest ? <span className="call-name-rest">{rest}</span> : null}
    </>
  );
}

function Stop({ state, helper, personSet, stopEmail, onHungUp, onFalseAlarm, saving }: Omit<Props, "showReminder" | "onSaidIt" | "problem" | "quiet">) {
  const t = useT();
  const s = t.listening.advice.stop;
  const e = t.helperEmail;
  return (
    <div className="status-block stop-block" data-status-block data-testid="status-stop">
      <h2 className="stop-head">
        <Octagon />
        <span className="stop-word">{s.word}</span>
      </h2>
      <p className="stop-line">
        <span className="wording-long">{s.hangUp.long}</span>
        <span className="wording-short">{s.hangUp.short}</span>
      </p>
      <p className="stop-line stop-codes">
        <span className="wording-long">{s.codes.long}</span>
        <span className="wording-short">{s.codes.short}</span>
      </p>
      <button type="button" className="stop-button" onClick={onHungUp} disabled={saving} data-testid="i-hung-up">
        {saving ? s.saving : s.hungUp}
      </button>
      {!personSet ? (
        <p className="stop-call" data-testid="stop-call-trust">
          {s.callSomeone}
        </p>
      ) : null}
      {helper?.phone ? (
        <p className="stop-call" data-testid="stop-call">
          <span className="wording-long">
            {s.call.long}
            <HelperName name={helper.name} />
            {t.format.colon}
          </span>
          <span className="wording-short">
            {s.call.short}
            <HelperName name={helper.name} />
            {t.format.colon}
          </span>{" "}
          <span className="nowrap">{helper.phone}</span>
        </p>
      ) : null}
      {stopEmail.phase === "sending" ? (
        <p className="stop-email-pending" data-testid="stop-email-status">
          {e.emailing(stopEmail.helperName)}
        </p>
      ) : null}
      {stopEmail.phase === "sent" ? (
        <HelperEmailStatus testId="stop-email-status">
          {stopEmailedLine(stopEmail.helperName, stopEmail.emailedAt, t)}
        </HelperEmailStatus>
      ) : null}
      {stopEmail.phase === "call" ? (
        <p className="stop-email-failed" data-testid="stop-call-helper">
          {e.pleaseCall(stopEmail.helperName)}
        </p>
      ) : null}
      {stopEmail.phase === "failed" ? (
        <p className="stop-email-failed" data-testid="stop-email-status">
          {e.stopFailed(stopEmail.helperName)}
        </p>
      ) : null}
      {state.reasons[0]?.why ? <p className="stop-why">{s.why(state.reasons[0].why)}</p> : null}
      {/* Slice 63 (issue 119, the designer's PR 159 wording): the last STOP step on the smallest
          phones shows "False alarm"; the button's name stays "This is a false alarm". */}
      <button
        type="button"
        className="stop-false"
        onClick={onFalseAlarm}
        disabled={saving}
        data-testid="false-alarm"
        aria-label={s.falseAlarm}
      >
        <span className="false-alarm-long">{s.falseAlarm}</span>
        <span className="false-alarm-short">{s.falseAlarmShort}</span>
      </button>
    </div>
  );
}

export function AdvicePanel(props: Props) {
  const label = useT().listening.advice.label;
  const level: Level = props.state.level;
  return (
    <section className={`advice advice-${level}`} data-advice aria-label={label} aria-live="polite" data-testid="advice">
      {level === "ok" ? <Calm showReminder={props.showReminder} onSaidIt={props.onSaidIt} problem={props.problem} quiet={props.quiet} /> : null}
      {level === "careful" ? <Careful state={props.state} /> : null}
      {level === "stop" ? <Stop {...props} /> : null}
    </section>
  );
}
