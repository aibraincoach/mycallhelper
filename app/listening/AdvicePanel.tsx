"use client";

import { useEffect, useId, useRef } from "react";
import { HelperEmailStatus } from "@/components/HelperEmailStatus";
import { EMAILING_HELPER, STOP_CALL_HELPER, STOP_EMAIL_FAILED, stopEmailedLine } from "@/lib/helper-email/display";
import { splitFirstName } from "@/lib/listening/first-name";
import { QUIET_CARD } from "@/lib/listening/hearing";
import type { Level, LevelState } from "@/lib/listening/level";
import { PROBLEMS, PROBLEM_TEXT_SHORT, type ListeningProblemKind } from "@/lib/listening/problems";
import { ActionIcon } from "@/components/ActionIcon";

// The Advice panel (packet §0 rules 1, 5, 6; §4.4–§4.6), ported from
// design/mockups. The pinned status block never scrolls; the calm reference
// card scrolls in its own box. Drop steps are classes on the screen root,
// applied live by useLiveFit; short wording at 175% and 200% and the "Why"
// line (landscape, normal text) are CSS.

export const RECORDING_LINE = "Just so you know, this call is being recorded.";
/**
 * Phones at 175%+ in calm (PM decision, option 1): the reminder takes the
 * status card's place until "I said it", labelled "Say:" with the full
 * sentence if it fits. Measured (wave C): the full sentence leaves 2px of
 * the newest note's line at 175% and 0px at 200%, so phones at 175%+ use
 * this shorter sentence.
 */
export const RECORDING_LINE_FALLBACK = "This call is being recorded.";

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
export type ListeningProblem = { kind: ListeningProblemKind; onTryAgain: () => void; busy?: boolean; failed?: boolean } | null;

type Props = {
  state: LevelState;
  /** Drawn only in calm (designer: during Be careful or STOP the warning keeps its place). */
  problem: ListeningProblem;
  helper: HelperLine;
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
function ProblemCard({ problem }: { problem: NonNullable<ListeningProblem> }) {
  const copy = PROBLEMS[problem.kind];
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
          problem.failed ? "It didn't start again. Press Try again." : copy.text
        ) : (
          <>
            <span className="problem-text-long">{copy.text}</span>
            <span className="problem-text-short">{PROBLEM_TEXT_SHORT}</span>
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
        {problem.kind === "f" && busy ? "Trying again…" : "Try again"}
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
  return (
    <>
      <div className="status-block" data-status-block>
        {problem ? <ProblemCard problem={problem} /> : null}
        {!problem && showReminder ? (
          // #16 (PM decision D4): calm only; hidden when the level rises; back
          // after a false alarm unless "I said it" was pressed.
          <div className="reminder" data-testid="recording-reminder">
            <p className="reminder-line">
              <span className="reminder-long">Say this: &ldquo;{RECORDING_LINE}&rdquo;</span>
              <span className="reminder-short">&ldquo;{RECORDING_LINE_FALLBACK}&rdquo;</span>
            </p>
            <button type="button" className="text-button reminder-button" onClick={onSaidIt}>
              <ActionIcon name="check" />
              I said it
            </button>
          </div>
        ) : null}
        {!problem && quiet ? (
          // Slice 57 (issue 178, designer ruling): the problem card's neutral look; no green,
          // no amber, no tick while the app can't hear the call.
          <div className="problem-card status-quiet" data-testid="status-quiet">
            <h2 className="problem-title">{QUIET_CARD.title}</h2>
            <p className="status-quiet-text">
              <span className="status-quiet-fix">{QUIET_CARD.fix}</span> <span className="status-quiet-why">{QUIET_CARD.why}</span>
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
              <span className="wording-long">No warning signs so far</span>
              <span className="wording-short">No warning signs</span>
            </span>
          </h2>
          <p className="status-line calm-line">I&apos;m listening. Talk as you normally would.</p>
        </div>
        )}
      </div>
      {/* Slice 25 (issue 104, PM ruling 23:24Z): the card is named by the title it shows
          (hidden on phones, where it is still the name); no new words, no visual change. */}
      <div className="reference-card" tabIndex={0} role="group" aria-labelledby={askTitleId} data-testid="reference-card">
        <p className="reference-phone">
          <b>Hang up</b> if they ask for a code, a password, a card number, gift cards, or to see your screen.
        </p>
        <div className="reference-wide">
          <p className="ask-title" id={askTitleId}>
            Hang up if anyone asks for:
          </p>
          <ul className="ask-list">
            <li>A code sent to your phone</li>
            <li>Your password, PIN or card number</li>
            <li>Gift cards, crypto or a money transfer</li>
            <li>To see or control your screen</li>
          </ul>
        </div>
      </div>
    </>
  );
}

function Careful({ state }: { state: LevelState }) {
  return (
    <div className="status-block" data-status-block>
      {/* Slice 36 (#86, boards design/fixes/*Careful*): what they said sits in a white box
          inside the card, after "Something in this call…". */}
      <div className="status-card status-card-careful" data-testid="status-careful">
        <h2 className="status-title careful-title">
          <CarefulIcon />
          Be careful
        </h2>
        <p className="status-line careful-line">Something in this call is a warning sign.</p>
        {state.reasons.length ? (
          <div className="reason" data-testid="reason">
            {state.reasons.map((r, i) => (
              <div key={i} className="reason-item">
                <p className="reason-quote">
                  They said: <b>&ldquo;{r.quote}&rdquo;</b>
                </p>
                <p className="reason-why">{r.why}</p>
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <p className="what-to-do">
        <span className="todo-long">Don&apos;t give out any information. Ask who they are and say you&apos;ll call back.</span>
        <span className="todo-short">Don&apos;t give out any information.</span>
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

function Stop({ state, helper, stopEmail, onHungUp, onFalseAlarm, saving }: Omit<Props, "showReminder" | "onSaidIt" | "problem" | "quiet">) {
  return (
    <div className="status-block stop-block" data-status-block data-testid="status-stop">
      <h2 className="stop-head">
        <Octagon />
        <span className="stop-word">STOP</span>
      </h2>
      <p className="stop-line">
        <span className="wording-long">Hang up the phone now.</span>
        <span className="wording-short">Hang up now.</span>
      </p>
      <p className="stop-line stop-codes">
        <span className="wording-long">Don&apos;t share any codes. Don&apos;t install anything.</span>
        <span className="wording-short">Don&apos;t share any codes.</span>
      </p>
      <button type="button" className="stop-button" onClick={onHungUp} disabled={saving} data-testid="i-hung-up">
        {saving ? "Saving…" : "I hung up"}
      </button>
      {helper?.phone ? (
        <p className="stop-call" data-testid="stop-call">
          <span className="wording-long">
            Then call <HelperName name={helper.name} />:
          </span>
          <span className="wording-short">
            Call <HelperName name={helper.name} />:
          </span>{" "}
          <span className="nowrap">{helper.phone}</span>
        </p>
      ) : null}
      {stopEmail.phase === "sending" ? (
        <p className="stop-email-pending" data-testid="stop-email-status">
          {EMAILING_HELPER(stopEmail.helperName)}
        </p>
      ) : null}
      {stopEmail.phase === "sent" ? (
        <HelperEmailStatus testId="stop-email-status">
          {stopEmailedLine(stopEmail.helperName, stopEmail.emailedAt)}
        </HelperEmailStatus>
      ) : null}
      {stopEmail.phase === "call" ? (
        <p className="stop-email-failed" data-testid="stop-call-helper">
          {STOP_CALL_HELPER(stopEmail.helperName)}
        </p>
      ) : null}
      {stopEmail.phase === "failed" ? (
        <p className="stop-email-failed" data-testid="stop-email-status">
          {STOP_EMAIL_FAILED(stopEmail.helperName)}
        </p>
      ) : null}
      {state.reasons[0]?.why ? <p className="stop-why">Why: {state.reasons[0].why}</p> : null}
      {/* Slice 63 (issue 119, the designer's PR 159 wording): the last STOP step on the smallest
          phones shows "False alarm"; the button's name stays "This is a false alarm". */}
      <button
        type="button"
        className="stop-false"
        onClick={onFalseAlarm}
        disabled={saving}
        data-testid="false-alarm"
        aria-label="This is a false alarm"
      >
        <span className="false-alarm-long">This is a false alarm</span>
        <span className="false-alarm-short">False alarm</span>
      </button>
    </div>
  );
}

export function AdvicePanel(props: Props) {
  const level: Level = props.state.level;
  return (
    <section className={`advice advice-${level}`} data-advice aria-label="Advice" aria-live="polite" data-testid="advice">
      {level === "ok" ? <Calm showReminder={props.showReminder} onSaidIt={props.onSaidIt} problem={props.problem} quiet={props.quiet} /> : null}
      {level === "careful" ? <Careful state={props.state} /> : null}
      {level === "stop" ? <Stop {...props} /> : null}
    </section>
  );
}
