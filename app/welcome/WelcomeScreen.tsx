"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { clearHelper, getHelper, setHelper } from "@/lib/db";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { decideHelperSave, type HelperFields } from "@/lib/helper";

// Copy is verbatim from build packet §4.1 and §6, plus the recording line
// fixed by #1/#16. The only new words are the framing "Tell the person on
// the phone:" — flagged for review.
const EMAIL_ERROR = "Please check the email address.";
// Packet §0 button-states table: the existing save-failure copy.
const SAVE_ERROR = "Couldn't save. Try again";

type Fields = HelperFields;
const EMPTY: Fields = { name: "", email: "", phone: "" };

export function WelcomeScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const editMode = params.get("mode") === "edit";

  const [fields, setFields] = useState<Fields>(EMPTY);
  const [loaded, setLoaded] = useState(!editMode);
  const [error, setError] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const nameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const errorId = useId();

  const barRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const emailFieldRef = useRef<HTMLDivElement>(null);
  const saveErrorRef = useRef<HTMLParagraphElement>(null);

  // The buttons sit in a bar pinned to the bottom of the screen. Its height
  // changes with the text size, so measure it live and publish it as
  // --welcome-bar-h: the page pads its bottom by it (the bar never covers the
  // last content), and while Welcome is mounted the document's
  // scroll-padding-bottom uses it, so anything scrolled or focused into view
  // lands above the bar, not behind it.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--welcome-bar-h", `${bar.getBoundingClientRect().height}px`);
    publish();
    root.classList.add("welcome-bar-active");
    const observer = new ResizeObserver(publish);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.classList.remove("welcome-bar-active");
      root.style.removeProperty("--welcome-bar-h");
    };
  }, []);

  // When an error appears, bring it into view above the bar.
  useEffect(() => {
    if (!error) return;
    // The whole email field (input and its error), then focus without a
    // second scroll — the accessible pattern for an invalid field.
    emailFieldRef.current?.scrollIntoView({ block: "nearest" });
    emailRef.current?.focus({ preventScroll: true });
  }, [error]);

  useEffect(() => {
    if (saveFailed) saveErrorRef.current?.scrollIntoView({ block: "nearest" });
  }, [saveFailed]);

  // Edit mode: prefill from storage.
  useEffect(() => {
    if (!editMode) return;
    let cancelled = false;
    getHelper()
      .then((helper) => {
        if (cancelled) return;
        if (helper) setFields({ name: helper.name, email: helper.email, phone: helper.phone ?? "" });
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [editMode]);

  const update = (key: keyof Fields) => (value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    if (error) setError(false);
    if (saveFailed) setSaveFailed(false);
  };

  const finish = () => {
    if (!editMode) markFirstVisitDone();
    router.push("/");
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const outcome = decideHelperSave(fields);
    setSaveFailed(false);
    if (outcome.kind === "invalid") {
      setError(true);
      return;
    }
    setBusy(true);
    try {
      if (outcome.kind === "save") {
        await setHelper(outcome.helper);
      } else if (editMode) {
        // Every field cleared in edit mode removes the helper.
        await clearHelper();
      }
    } catch {
      // A failed save is never silent: say so, stay here, and do not move on
      // (the first-visit flag stays unset, nothing new is stored).
      setBusy(false);
      setSaveFailed(true);
      return;
    }
    finish();
  };

  const onSkip = () => {
    // "Skip for now" saves no helper.
    finish();
  };

  return (
    <div className="welcome">
      <h1>Welcome to My Call Helper</h1>

      <h2>How it works</h2>
      <ol className="welcome-steps" data-testid="how-it-works">
        <li>When you&apos;re on a phone call, turn on the speaker on your phone.</li>
        <li>Put the phone next to this screen and press Start listening.</li>
        <li>I&apos;ll write notes as you talk and warn you if it sounds like a scam.</li>
      </ol>

      <h2>Good to know</h2>
      <ul className="welcome-notes" data-testid="good-to-know">
        <li>What I hear is sent over the internet so I can write notes. I don&apos;t keep the recording.</li>
        <li>Your notes are saved on this computer or tablet only.</li>
        <li>If you clear your browser&apos;s history, your notes will be deleted.</li>
        <li>
          I can make mistakes. If you&apos;re not sure about a call, hang up and call back on a number you
          trust, like the one on your bill or bank card.
        </li>
        <li>
          Tell the person on the phone: &ldquo;Just so you know, this call is being recorded.&rdquo;
        </li>
      </ul>

      <h2>Someone I can warn for you (optional)</h2>
      <p className="welcome-intro">
        If a call sounds like a scam, I&apos;ll email this person so they can check on you.
      </p>

      <form onSubmit={onSubmit} noValidate aria-busy={!loaded} data-testid="helper-form">
        <div className="field">
          <label htmlFor={nameId}>Their name</label>
          <input
            id={nameId}
            name="name"
            type="text"
            autoComplete="off"
            placeholder="Sarah"
            value={fields.name}
            disabled={!loaded}
            onChange={(event) => update("name")(event.target.value)}
          />
        </div>

        <div className="field" ref={emailFieldRef}>
          <label htmlFor={emailId}>Their email</label>
          <input
            id={emailId}
            ref={emailRef}
            name="email"
            type="email"
            autoComplete="off"
            inputMode="email"
            value={fields.email}
            disabled={!loaded}
            aria-invalid={error ? "true" : "false"}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => update("email")(event.target.value)}
          />
          {error ? (
            <p id={errorId} className="field-error" role="alert" data-testid="email-error">
              {EMAIL_ERROR}
            </p>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor={phoneId}>Their phone number (optional)</label>
          <input
            id={phoneId}
            name="phone"
            type="tel"
            autoComplete="off"
            inputMode="tel"
            value={fields.phone}
            disabled={!loaded}
            onChange={(event) => update("phone")(event.target.value)}
          />
        </div>

        {saveFailed ? (
          <p className="field-error" role="alert" data-testid="save-error" ref={saveErrorRef}>
            {SAVE_ERROR}
          </p>
        ) : null}

        {/* Pinned to the bottom of the screen (position: fixed), but still inside
            the form, so the buttons stay real form buttons and tab order is
            unchanged: through the fields, then the bar. "Welcome actions" is an
            accessible name only, not visible copy. */}
        <div
          className="welcome-bar"
          role="region"
          aria-label="Welcome actions"
          data-testid="welcome-bar"
          ref={barRef}
        >
          <div className="welcome-bar-inner">
          {editMode ? (
            <button type="submit" className="button button-primary" disabled={!loaded || busy}>
              Save changes
            </button>
          ) : (
            <>
              <button type="submit" className="button button-primary" disabled={busy}>
                Save and continue
              </button>
              <button type="button" className="button button-secondary" disabled={busy} onClick={onSkip}>
                Skip for now
              </button>
            </>
          )}
          </div>
        </div>
      </form>
    </div>
  );
}
