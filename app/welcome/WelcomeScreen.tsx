"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { clearHelper, getHelper, setHelper } from "@/lib/db";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { decideHelperSave, type HelperFields } from "@/lib/helper";
import styles from "./welcome.module.css";

const EMAIL_ERROR = "Please check the email address.";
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

  useEffect(() => {
    if (!error) return;
    emailFieldRef.current?.scrollIntoView({ block: "nearest" });
    emailRef.current?.focus({ preventScroll: true });
  }, [error]);

  useEffect(() => {
    if (saveFailed) saveErrorRef.current?.scrollIntoView({ block: "nearest" });
  }, [saveFailed]);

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
        await clearHelper();
      }
    } catch {
      setBusy(false);
      setSaveFailed(true);
      return;
    }
    finish();
  };

  const onSkip = () => {
    finish();
  };

  return (
    <div className={styles.welcomeRoot}>
      <h1 className={styles.title}>Welcome to My Call Helper</h1>

      <form onSubmit={onSubmit} noValidate aria-busy={!loaded} data-testid="helper-form" className={styles.columns}>
        <div className={styles.primaryColumn}>
          <section>
            <h2 className={styles.sectionTitle}>How it works</h2>
            <ol className={styles.steps} data-testid="how-it-works">
              <li className={styles.stepRow}>
                <span className={styles.stepBadge} aria-hidden="true" />
                <span className={styles.stepText}>
                  When you&apos;re on a phone call, turn on the speaker on your phone.
                </span>
              </li>
              <li className={styles.stepRow}>
                <span className={styles.stepBadge} aria-hidden="true" />
                <span className={styles.stepText}>
                  Put the phone next to this screen and press <b>Start listening</b>.
                </span>
              </li>
              <li className={styles.stepRow}>
                <span className={styles.stepBadge} aria-hidden="true" />
                <span className={styles.stepText}>
                  I&apos;ll write notes as you talk and warn you if it sounds like a scam.
                </span>
              </li>
            </ol>
          </section>

          <section className={styles.goodToKnow}>
            <h2 className={styles.sectionTitle}>Good to know</h2>
            <ul className={styles.notes} data-testid="good-to-know">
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
          </section>
        </div>

        <section className={styles.helperCard}>
          <h2 className={styles.helperTitle}>
            Someone I can warn for you <span className={styles.helperTitleOptional}>(optional)</span>
          </h2>
          <p className={styles.intro}>
            If a call sounds like a scam, I&apos;ll email this person so they can check on you.
          </p>

          <div className={styles.field}>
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

          <div className={styles.field} ref={emailFieldRef}>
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
              <p id={errorId} className={styles.fieldError} role="alert" data-testid="email-error">
                {EMAIL_ERROR}
              </p>
            ) : null}
          </div>

          <div className={styles.field}>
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
            <p className={styles.fieldError} role="alert" data-testid="save-error" ref={saveErrorRef}>
              {SAVE_ERROR}
            </p>
          ) : null}
        </section>

        <div
          className={styles.welcomeBar}
          role="region"
          aria-label="Welcome actions"
          data-testid="welcome-bar"
          ref={barRef}
        >
          <div className={styles.welcomeBarInner}>
            {editMode ? (
              <button type="submit" className={styles.primaryBtn} disabled={!loaded || busy}>
                Save changes
              </button>
            ) : (
              <>
                <button type="submit" className={styles.primaryBtn} disabled={busy}>
                  Save and continue
                </button>
                <button type="button" className={styles.secondaryBtn} disabled={busy} onClick={onSkip}>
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