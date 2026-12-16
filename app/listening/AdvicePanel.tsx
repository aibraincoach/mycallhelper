"use client";

import type { Level, LevelState } from "@/lib/listening/level";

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

type Props = {
  state: LevelState;
  helper: HelperLine;
  showReminder: boolean;
  onSaidIt: () => void;
  onHungUp: () => void;
  onFalseAlarm: () => void;
  saving: boolean;
};

function Octagon() {
  return (
    <svg className="stop-octagon" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <polygon points="12,1 28,1 39,12 39,28 28,39 12,39 1,28 1,12" fill="none" stroke="currentColor" strokeWidth="4" />
      <rect x="17" y="10" width="6" height="14" rx="3" fill="currentColor" />
      <circle cx="20" cy="30" r="3.5" fill="currentColor" />
    </svg>
  );
}

function Calm({ showReminder, onSaidIt }: { showReminder: boolean; onSaidIt: () => void }) {
  return (
    <>
      <div className="status-block" data-status-block>
        {showReminder ? (
          // #16 (PM decision D4): calm only; hidden when the level rises; back
          // after a false alarm unless "I said it" was pressed.
          <div className="reminder" data-testid="recording-reminder">
            <p className="reminder-line">
              <span className="reminder-long">Say this: &ldquo;{RECORDING_LINE}&rdquo;</span>
              <span className="reminder-short">Say: &ldquo;{RECORDING_LINE_FALLBACK}&rdquo;</span>
            </p>
            <button type="button" className="button reminder-button" onClick={onSaidIt}>
              I said it
            </button>
          </div>
        ) : null}
        <div className="status-card status-card-ok" data-testid="status-ok">
          <p className="status-title">
            <span className="wording-long">No warning signs so far</span>
            <span className="wording-short">No warning signs</span>
          </p>
          <p className="status-line calm-line">I&apos;m listening. Talk as you normally would.</p>
        </div>
      </div>
      <div className="reference-card" tabIndex={0} aria-label="Hang up if anyone asks for:" data-testid="reference-card">
        <div>
          <p className="ask-title">Hang up if anyone asks for:</p>
          <ul className="ask-list">
            <li>A code sent to your phone</li>
            <li>Your password or PIN</li>
            <li>Gift cards, crypto or a money transfer</li>
            <li>To see or control your screen</li>
            <li>Your bank card or account numbers</li>
          </ul>
        </div>
        <p className="tip">You can always say &ldquo;I&apos;ll call you back&rdquo;, hang up, and call the number on your bill or card.</p>
      </div>
    </>
  );
}

function Careful({ state }: { state: LevelState }) {
  return (
    <div className="status-block" data-status-block>
      <div className="status-card status-card-careful" data-testid="status-careful">
        <p className="status-title">Be careful</p>
        <p className="status-line careful-line">Something in this call is a warning sign.</p>
      </div>
      {state.reasons.length ? (
        <div className="reason" data-testid="reason">
          {state.reasons.map((r, i) => (
            <div key={i} className="reason-item">
              <p className="reason-quote">&ldquo;{r.quote}&rdquo;</p>
              <p className="reason-why">{r.why}</p>
            </div>
          ))}
        </div>
      ) : null}
      <p className="what-to-do">
        <span className="todo-long">Don&apos;t give out any information. Ask who they are and say you&apos;ll call back.</span>
        <span className="todo-short">Don&apos;t give out any information.</span>
      </p>
    </div>
  );
}

function Stop({ state, helper, onHungUp, onFalseAlarm, saving }: Omit<Props, "showReminder" | "onSaidIt">) {
  return (
    <div className="status-block stop-block" data-status-block data-testid="status-stop">
      <div className="stop-head">
        <Octagon />
        <span className="stop-word">STOP</span>
      </div>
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
          <span className="wording-long">Then call {helper.name}:</span>
          <span className="wording-short">Call {helper.name}:</span>{" "}
          <span className="nowrap">{helper.phone}</span>
        </p>
      ) : null}
      {state.reasons[0]?.why ? <p className="stop-why">Why: {state.reasons[0].why}</p> : null}
      <button type="button" className="stop-false" onClick={onFalseAlarm} disabled={saving} data-testid="false-alarm">
        This is a false alarm
      </button>
    </div>
  );
}

export function AdvicePanel(props: Props) {
  const level: Level = props.state.level;
  return (
    <section className={`advice advice-${level}`} data-advice aria-label="Advice" aria-live="polite" data-testid="advice">
      {level === "ok" ? <Calm showReminder={props.showReminder} onSaidIt={props.onSaidIt} /> : null}
      {level === "careful" ? <Careful state={props.state} /> : null}
      {level === "stop" ? <Stop {...props} /> : null}
    </section>
  );
}
