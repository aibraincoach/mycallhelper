"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { HelperEmailStatus } from "@/components/HelperEmailStatus";
import { stopEmailedLine } from "@/lib/helper-email/display";
import { splitFirstName } from "@/lib/listening/first-name";
import { cardReason, type Level, type LevelState } from "@/lib/listening/level";
import { problemsCopy, type ListeningProblemKind } from "@/lib/listening/problems";
import { en } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";
import { ActionIcon } from "@/components/ActionIcon";
import { NotHearingMark } from "@/components/TopBar";
import { HelpSheet } from "./HelpSheet";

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
  | { kind: ListeningProblemKind; onTryAgain: () => void; busy?: boolean; failed?: boolean }
  /** Slice 37 Part B (B3): listening stopped itself; the same slot, never "Something went wrong". */
  | { kind: "stopped"; reason: "max" | "quiet" | "closed"; busy: boolean; onStartAgain: () => void }
  | null;

type Props = {
  state: LevelState;
  /** Issues 413 and 432: the Be careful, STOP or problem card, and a mark where its words end, for useBarFit and "More below". */
  cardRef?: Ref<HTMLDivElement>;
  endRef?: Ref<HTMLSpanElement>;
  /** Drawn only in calm (designer: during Be careful or STOP the warning keeps its place). */
  problem: ListeningProblem;
  /** Issue 435: the app isn't hearing the call; Be careful and STOP say so in one row under the card. */
  notHearing?: { busy: boolean; onTryAgain: () => void } | null;
  helper: HelperLine;
  /** Warm boards (issue 236, designer ruling): STOP says "Call someone you trust." until a person is set. */
  personSet: boolean;
  stopEmail: StopEmailUi;
  /** Issue 466: the "Say this first" card, on a real call until "I said it". */
  showReminder: boolean;
  /** "I said it" was just pressed: the calm card comes without a fade or an announcement. */
  justSaid: boolean;
  /**
   * Slice 57 (issue 178): calm, no problem, and no sound for 10 s. The card must not say
   * "No warning signs" while the app can't hear the call; it shows the designer's quiet card.
   */
  quiet: boolean;
  onSaidIt: () => void;
  onHungUp: () => void;
  onFalseAlarm: () => void;
  saving: boolean;
  /** Issue 465: the live words, when there is no room for them above the bar. */
  live?: ReactNode;
  /** Issue 382: notes are on screen. While a reload reconnects they are not, so STOP leaves out "Your notes are still below." */
  notesShown?: boolean;
  /** V4-5: after hanging up (or Stop) the card shows the countdown to the summary. */
  after?: { warning: boolean; hungUp: boolean; count: number; held: boolean; opening: boolean; waiting?: boolean } | null;
  /** Issue 380: STOP found after hang-up. The live STOP card, with no "I hung up". */
  afterHangUp?: boolean;
};

export type AfterCallUi = NonNullable<Props["after"]>;

/** Slice 36 (#86, design/fixes/careful.py): the warning triangle before "Be careful". */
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
 * Issue 432: no words ever go. What doesn't fit scrolls, with "More below".
 */
function ProblemCard({ problem, cardRef, endRef }: { problem: Extract<NonNullable<ListeningProblem>, { kind: "c" | "d" | "f" }> } & Pick<Props, "cardRef" | "endRef">) {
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
    <div ref={cardRef} className="problem-card" data-testid={`problem-${problem.kind}`}>
      <h2 className="problem-title">
        <AlertIcon />
        <span>{copy.title}</span>
      </h2>
      <p className="problem-text">
        {/* Designer review of PR 216: after a failed Try again the card says so. */}
        {problem.kind === "f" && problem.failed ? t.problems.retryFailed : copy.text}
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
      <span ref={endRef} className="v4-card-end" aria-hidden="true" />
    </div>
  );
}

/**
 * Slice 37 Part B (B3): listening stopped itself (45 minutes, 10 quiet minutes, or the session
 * closed). The problem card's place and fit steps; no alert icon (nothing went wrong). "Start
 * again" stays busy (disabled, aria-busy, same words and size) until the new session is open.
 */
function StoppedCard({ stopped, cardRef, endRef }: { stopped: Extract<NonNullable<ListeningProblem>, { kind: "stopped" }> } & Pick<Props, "cardRef" | "endRef">) {
  const t = useT().listening.sessionStopped;
  return (
    <div ref={cardRef} className="problem-card" data-testid="session-stopped" data-reason={stopped.reason}>
      <h2 className="problem-title">
        <span>{t.title}</span>
      </h2>
      <p className="problem-text">{stopped.reason === "quiet" ? t.quiet : t.max}</p>
      {/* Item 9 (board Missing-D frame 15): the "If you're not sure..." line is muted and smaller. */}
      {stopped.reason !== "quiet" ? <p className="problem-trust">{t.trust}</p> : null}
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
      <span ref={endRef} className="v4-card-end" aria-hidden="true" />
    </div>
  );
}

/** Issue 466 (designer on issue 16): the words to say, until "I said it". */
function SayThis({ onSaidIt, endRef }: { onSaidIt: () => void } & Pick<Props, "endRef">) {
  const t = useT();
  const a = t.listening.advice;
  // Filled a moment after it is on the page, or a screen reader would not say it.
  const [spoken, setSpoken] = useState("");
  const line = `${a.sayThisFirst}${a.recordingLine}`;
  useEffect(() => {
    const id = setTimeout(() => setSpoken(line), 300);
    return () => clearTimeout(id);
  }, [line]);
  return (
    <>
      <p className="visually-hidden" aria-live="polite" data-testid="say-this-spoken">
        {spoken}
      </p>
      <div className="v4-card v4-say" aria-live="off" data-testid="recording-reminder">
        <p className="v4-say-label">{t.listening.v4.sayThisFirst}</p>
        <p className="v4-say-line">{t.format.quote(a.recordingLine)}</p>
        <button type="button" className="v4-say-button" onClick={onSaidIt} data-testid="said-it">
          {a.saidIt}
        </button>
        <span ref={endRef} className="v4-card-end" aria-hidden="true" />
      </div>
    </>
  );
}

function Calm({
  showReminder,
  justSaid,
  onSaidIt,
  problem,
  quiet,
  onOpenHelp,
  moreHelpRef,
  cardRef,
  endRef,
}: {
  showReminder: boolean;
  justSaid: boolean;
  onSaidIt: () => void;
  problem: ListeningProblem;
  quiet: boolean;
  onOpenHelp: () => void;
  moreHelpRef: Ref<HTMLButtonElement>;
} & Pick<Props, "cardRef" | "endRef">) {
  const t = useT();
  const q = t.listening.quietCard;
  // Focus moves only if "I said it" had it (it goes with the button).
  const spaceRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const said = () => {
    moveFocus.current = document.activeElement?.getAttribute("data-testid") === "said-it";
    onSaidIt();
  };
  useLayoutEffect(() => {
    if (showReminder || !moveFocus.current) return;
    moveFocus.current = false;
    spaceRef.current?.querySelector<HTMLElement>(".v4-tip, button, a")?.focus({ preventScroll: true });
  }, [showReminder]);
  // A problem goes under the reminder: then the words to fit are both cards.
  if (showReminder) {
    const under = !!problem || quiet;
    return (
      <div ref={cardRef} className="v4-say-stack">
        <div className="v4-warn">
          <SayThis onSaidIt={said} endRef={under ? undefined : endRef} />
        </div>
        {under ? <Calm showReminder={false} justSaid={false} onSaidIt={onSaidIt} problem={problem} quiet={quiet} onOpenHelp={onOpenHelp} moreHelpRef={moreHelpRef} endRef={endRef} /> : null}
      </div>
    );
  }
  // V4 call screen (issue 318): the warning space is one fixed-size card under the title,
  // present from the first second. Calm holds the grey tip card; a problem or the quiet
  // card takes its place in the same space.
  return (
    <div ref={spaceRef} className="v4-warn" data-testid="warning-space">
      {problem?.kind === "stopped" ? <StoppedCard stopped={problem} cardRef={cardRef} endRef={endRef} /> : problem ? <ProblemCard problem={problem} cardRef={cardRef} endRef={endRef} /> : null}
      {!problem && quiet ? (
        <div ref={cardRef} className="problem-card status-quiet" data-testid="status-quiet">
          <h2 className="problem-title">
            <span>{q.title}</span>
          </h2>
          {/* Item 9 (frame 13): the "I can't check for warning signs..." line is its own muted line. */}
          <p className="status-quiet-text">
            <span className="status-quiet-fix">{q.fix}</span>{" "}
            <span className="status-quiet-why">{q.why}</span>
          </p>
          {/* Issue 385: opens the "If I can't hear the call" sheet on this screen, so the
              call and its checks keep running. */}
          <button
            type="button"
            ref={moreHelpRef}
            className="quiet-more-help"
            data-testid="quiet-more-help"
            onClick={onOpenHelp}
          >
            {t.help.moreHelp}
          </button>
          <span ref={endRef} className="v4-card-end" aria-hidden="true" />
        </div>
      ) : null}
      {!problem && !quiet ? (
        <div
          ref={cardRef}
          tabIndex={-1}
          aria-live={justSaid ? "off" : undefined}
          className={justSaid ? "v4-card v4-tip" : "v4-card v4-tip v4-in"}
          data-testid="tip-card"
        >
          <div className="v4-tip-label">{t.listening.v4.watchFor}</div>
          <p className="v4-tip-rule">{t.listening.hangUpRule}</p>
          <p className="v4-tip-calm">{t.listening.v4.watchCalm}</p>
          <span ref={endRef} className="v4-card-end" aria-hidden="true" />
        </div>
      ) : null}
    </div>
  );
}

function Careful({ state, cardRef, endRef }: Pick<Props, "state" | "cardRef" | "endRef">) {
  const c = useT().listening.advice.careful;
  const f = useT().format;
  const r = cardReason(state);
  // V4-2 (issue 318): the tip card becomes an amber card of the same size in the same
  // warning space: warning triangle + "Be careful", the quote, the why, bold advice.
  return (
    <div className="v4-warn" data-testid="warning-space">
      <div ref={cardRef} className="v4-card v4-careful v4-in" data-testid="status-careful" data-status-block>
        <h2 className="v4-careful-head" tabIndex={-1}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M12 3 22 20H2z" />
            <path d="M12 10v4M12 17v.5" />
          </svg>
          {c.title}
        </h2>
        {/* Issue 477: one reason; the others are tagged in the notes. */}
        {r ? (
          <div className="reason" data-testid="reason">
            <div className="reason-item">
              {/* Issue 384 (designer, 2026-12-26): a quote not said on the call is left out;
                  the warning, its level and its reason stay. */}
              {r.quote ? (
                <p className="reason-quote">
                  {c.theySaid}
                  <b>{f.quote(r.quote)}</b>
                </p>
              ) : null}
              {/* 326: a fact takes the reason's place; it reads 17px with a 12px gap. */}
              <p className={r.fact ? "reason-why reason-fact" : "reason-why"}>{r.why}</p>
            </div>
          </div>
        ) : null}
        <p className="what-to-do v4-careful-todo">
          {c.todo.long}
        </p>
        <span ref={endRef} className="v4-card-end" aria-hidden="true" />
      </div>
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

function Stop({ state, personSet, stopEmail, onFalseAlarm, saving, cardRef, endRef, notesShown = true, afterHangUp = false }: Omit<Props, "showReminder" | "onSaidIt" | "problem" | "quiet" | "helper" | "onHungUp">) {
  const t = useT();
  const s = t.listening.advice.stop;
  const v = t.listening.v4.stop;
  const e = t.helperEmail;
  const f = t.format;
  const reason = state.reasons[0];
  return (
    <div className="v4-warn" data-testid="warning-space">
      {/* V4-4: solid red card in the warning space, white text: STOP + Hang up now., the
          lighter THEY SAID box with the quote, the why and "Your notes are still below."
          Issue 380: after hang-up the second line is "Don't call them back." */}
      <div ref={cardRef} className="v4-card v4-stop v4-in" data-status-block data-testid="status-stop">
        <h2 className="v4-stop-head" data-pill-keep tabIndex={-1}>
          <span className="v4-stop-word stop-word">{v.word}</span>
          <span className="v4-stop-hangup stop-line">
            {afterHangUp ? s.noCallBack : s.hangUp.long}
          </span>
        </h2>
        {reason?.quote ? (
          <div className="v4-stop-quote" data-pill-keep data-testid="stop-quote">
            <span className="v4-stop-quote-label">{s.theySaidLabel}</span>
            <p className="v4-stop-quote-text">{f.quote(reason.quote)}</p>
          </div>
        ) : null}
        <p className="v4-stop-why" data-testid="stop-why">
          <span data-pill-keep>{reason?.why || s.codes.long}</span>{notesShown && !afterHangUp ? ` ${v.notesBelow}` : null}
        </p>
        {!personSet && !afterHangUp ? (
          <p className="v4-stop-call" data-pill-keep data-testid="stop-call-trust">
            {stopEmail.phase === "sampleNoPerson" ? e.sampleNoPerson : s.callSomeone}
          </p>
        ) : null}
        {stopEmail.phase === "sending" ? (
          <p className="v4-stop-email" data-testid="stop-email-status">
            {e.emailing(stopEmail.helperName)}
          </p>
        ) : null}
        {stopEmail.phase === "sent" ? (
          <HelperEmailStatus testId="stop-email-status">
            {stopEmailedLine(stopEmail.helperName, stopEmail.emailedAt, t)}
          </HelperEmailStatus>
        ) : null}
        {stopEmail.phase === "sample" ? (
          <HelperEmailStatus testId="stop-email-status">
            {e.sampleEmail(stopEmail.helperName)}
          </HelperEmailStatus>
        ) : null}
        {stopEmail.phase === "call" ? (
          <p className="v4-stop-email" data-pill-keep data-testid="stop-call-helper">
            {e.pleaseCall(stopEmail.helperName)}
          </p>
        ) : null}
        {stopEmail.phase === "failed" ? (
          <p className="v4-stop-email" data-testid="stop-email-status">
            {e.stopFailed(stopEmail.helperName)}
          </p>
        ) : null}
        {stopEmail.phase === "notConfirmed" ? (
          <HelperEmailStatus testId="stop-email-status">
            {e.notConfirmed(stopEmail.helperName)}
          </HelperEmailStatus>
        ) : null}
        {/* G5 default: the false alarm stays as a white underlined text link under the card. */}
        <button
          type="button"
          className="v4-stop-false stop-false"
          onClick={onFalseAlarm}
          disabled={saving}
          data-testid="false-alarm"
        >
          {s.falseAlarm}
        </button>
        <span ref={endRef} className="v4-card-end" aria-hidden="true" />
      </div>
    </div>
  );
}

function AfterCard({ after }: { after: AfterCallUi }) {
  const t = useT();
  const a = t.listening.v4.after;
  const green = after.warning && after.hungUp;
  const counting = !after.held && !after.opening && !after.waiting && after.count > 0;
  // V4-5: focus goes to the card heading when the card appears.
  const headRef = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    headRef.current?.focus();
  }, []);
  return (
    <div className="v4-warn" data-testid="warning-space">
      {/* V4-5: the STOP card fades into the green card (after STOP + I hung up) or the grey
          card (after Stop, or no warning): praise/plain title, "Everything they said is still
          below.", and the inner white box with the 5-second countdown. */}
      <div className={`v4-card v4-after v4-in ${green ? "v4-after-green" : "v4-after-grey"}`} data-testid="after-card">
        <div className="v4-after-head">
          {green ? (
            <span className="v4-after-mark v4-after-mark-green" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5 10 17 19 7" />
              </svg>
            </span>
          ) : (
            <span className="v4-after-mark v4-after-mark-grey" aria-hidden="true" />
          )}
          <span className="v4-after-title" ref={headRef} tabIndex={-1} data-testid="after-title">
            {green ? a.wellDone : a.stoppedTitle}
          </span>
        </div>
        <p className="v4-after-line">{a.stillBelow}</p>
        <div
          className="v4-after-box"
          data-waiting={after.waiting ? "true" : undefined}
          data-testid={after.waiting ? "after-waiting" : undefined}
          aria-hidden={after.waiting ? true : undefined}
        >
          {after.waiting || counting ? (
            <div className="v4-after-count">
              <span className="v4-after-ring" aria-hidden="true">
                {after.count}
              </span>
              <div className="v4-after-count-col">
                {/* Announced once when the card appears, never on every tick. */}
                <span className="visually-hidden" role="status">
                  {a.countdown(5)}
                </span>
                <div className="v4-after-count-text">{a.countdown(after.count)}</div>
                <div className="v4-after-dots" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span key={i} className={i < after.count ? "v4-dot v4-dot-on" : "v4-dot"} />
                  ))}
                </div>
              </div>
            </div>
          ) : after.held ? (
            <div className="v4-after-held" data-testid="after-held" role="status">
              <div className="v4-after-count-text">{a.waitTitle}</div>
              <div className="v4-after-sub">{a.waitLine}</div>
            </div>
          ) : (
            <div className="v4-after-opened" data-testid="after-opening">
              <div role="status" className="v4-after-count-text">
                {a.opening}
              </div>
              <div className="v4-after-sub">{a.openingLine}</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Issue 435 (designer): no card, no fill, no colour, so it never competes with the warning. The
    bar's hidden status line already says it once, so this row is not announced again. */
function NotHearingRow({ busy, onTryAgain, endRef }: { busy: boolean; onTryAgain: () => void } & Pick<Props, "endRef">) {
  const t = useT();
  return (
    <div className="v4-not-hearing" data-fit-skip aria-live="off" data-testid="not-hearing">
      <NotHearingMark className="v4-not-hearing-mark" />
      <span>{t.listening.v4.cantHearNow}</span>
      <button type="button" onClick={onTryAgain} disabled={busy} aria-busy={busy ? "true" : undefined} data-testid="not-hearing-try-again">
        {t.problems.tryAgain}
      </button>
      <span ref={endRef} className="v4-card-end" aria-hidden="true" />
    </div>
  );
}

export function AdvicePanel(props: Props) {
  const label = useT().listening.advice.label;
  const level: Level = props.state.level;
  // Issue 385: the "If I can't hear the call" sheet. It stays open across a quiet/calm
  // change, closes at once when Be careful or STOP arrives, and hands focus back to
  // "More help" when the person closes it.
  const [helpOpen, setHelpOpen] = useState(false);
  const helpTriggerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (level !== "ok") setHelpOpen(false);
  }, [level]);
  const closeHelp = () => {
    setHelpOpen(false);
    helpTriggerRef.current?.focus();
  };
  const helpShown = helpOpen && !props.after && level === "ok";
  // The row comes last, so the words end with it (issue 413's "More below").
  const row = !props.after && level !== "ok" ? props.notHearing : null;
  return (
    <>
      <section className={`advice advice-${level}`} data-advice aria-label={label} aria-live="polite" data-testid="advice">
        {props.after ? <AfterCard after={props.after} /> : null}
        {!props.after && level === "ok" ? <Calm showReminder={props.showReminder} justSaid={props.justSaid} onSaidIt={props.onSaidIt} problem={props.problem} quiet={props.quiet} onOpenHelp={() => setHelpOpen(true)} moreHelpRef={helpTriggerRef} cardRef={props.cardRef} endRef={props.endRef} /> : null}
        {!props.after && level === "careful" ? <Careful state={props.state} cardRef={props.cardRef} endRef={row ? undefined : props.endRef} /> : null}
        {!props.after && level === "stop" ? <Stop {...props} endRef={row ? undefined : props.endRef} /> : null}
        {row ? <NotHearingRow {...row} endRef={props.endRef} /> : null}
        {props.live}
      </section>
      {helpShown ? <HelpSheet onClose={closeHelp} /> : null}
    </>
  );
}
