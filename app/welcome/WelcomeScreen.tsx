"use client";

import { useHelperEmailLive } from "@/lib/helper-email/display";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { clearHelper, getHelper, setHelper } from "@/lib/db";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { clampHelperName, decideHelperSave, type HelperFields } from "@/lib/helper";
import { useT } from "@/lib/i18n/react";
import { PERSON_FIRST_NAME_MAX } from "@/lib/helper-email/person-name";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import styles from "./welcome.module.css";

// The words are in lib/i18n/en.ts (welcome). Slice 35 (review of PR 133): a save
// with no name says so on the name box (welcome.nameError).
const PHONE_QUERY = "(max-width: 499.98px)";
/** aria-describedby from the ids that apply (hint first, then the error). */
const describedBy = (...ids: Array<string | false | undefined>) => ids.filter(Boolean).join(" ") || undefined;

type Fields = Required<HelperFields>;
const EMPTY: Fields = { name: "", email: "", phone: "", personFirstName: "" };

function SayThisIcon() {
  return (
    <svg
      className={styles.sayThisIcon}
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 5h16v11H9l-5 4z" />
    </svg>
  );
}

export function WelcomeScreen() {
  const t = useT();
  const w = t.welcome;
  const HINTS = w.hints;
  const router = useRouter();
  const params = useSearchParams();
  const editMode = params.get("mode") === "edit";
  const emailLive = useHelperEmailLive();
  // Slice 32 (issue 89) and the large-print look (SPEC item 6, issue 94; designer on PR 193):
  // at every width each example is a line between the label and its box, never a placeholder.

  const [fields, setFields] = useState<Fields>(EMPTY);
  const [loaded, setLoaded] = useState(!editMode);
  /** Which boxes the last save flagged; null when none. */
  const [error, setError] = useState<{ name: boolean; email: boolean; firstNameOnly?: boolean } | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const nameId = useId();
  const emailId = useId();
  const phoneId = useId();
  const personNameId = useId();
  const personNameHintId = useId();
  const personNameErrorId = useId();
  const errorId = useId();
  const nameHintId = useId();
  const emailHintId = useId();
  const phoneHintId = useId();
  const nameErrorId = useId();
  const sayThisHeadingId = useId();

  const nameRef = useRef<HTMLInputElement>(null);
  const nameFieldRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const emailFieldRef = useRef<HTMLDivElement>(null);
  const saveErrorRef = useRef<HTMLParagraphElement>(null);
  const actionsRef = useRef<HTMLSpanElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dock = actionsRef.current;
    if (!dock) return;
    const narrow = window.matchMedia(PHONE_QUERY);
    const root = document.documentElement;
    const publish = () => {
      if (!narrow.matches) {
        root.classList.remove("welcome-dock-active");
        root.style.removeProperty("--welcome-dock-h");
        return;
      }
      root.style.setProperty("--welcome-dock-h", `${dock.getBoundingClientRect().height}px`);
      root.classList.add("welcome-dock-active");
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(dock);
    narrow.addEventListener("change", publish);
    return () => {
      observer.disconnect();
      narrow.removeEventListener("change", publish);
      root.classList.remove("welcome-dock-active");
      root.style.removeProperty("--welcome-dock-h");
    };
  }, []);

  useEffect(() => {
    if (!error) return;
    // The first flagged box takes focus; a first name alone sends focus to "Their name", the first empty helper box.
    const [field, input] = error.name || error.firstNameOnly ? [nameFieldRef, nameRef] : [emailFieldRef, emailRef];
    field.current?.scrollIntoView({ block: "nearest" });
    input.current?.focus({ preventScroll: true });
  }, [error]);

  useEffect(() => {
    if (!saveFailed) return;
    saveErrorRef.current?.scrollIntoView({ block: "nearest" });
    // Design review F9: Save was disabled while it worked, which can drop focus to the page.
    // Give it back to Save (enabled again) so a keyboard user can retry from where they were.
    const active = document.activeElement;
    if (!active || active === document.body) saveRef.current?.focus({ preventScroll: true });
  }, [saveFailed]);

  useEffect(() => {
    if (!editMode) return;
    let cancelled = false;
    getHelper()
      .then((helper) => {
        if (cancelled) return;
        if (helper)
          setFields({
            name: helper.name,
            email: helper.email,
            phone: helper.phone ?? "",
            personFirstName: helper.personFirstName ?? "",
          });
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
    // Issue 233 (R3): the helper name is kept to 80 characters, by code point (emoji never split).
    const next = key === "name" ? clampHelperName(value) : value;
    setFields((current) => ({ ...current, [key]: next }));
    if (error) setError(null);
    if (saveFailed) setSaveFailed(false);
  };

  const finish = () => {
    if (!editMode) markFirstVisitDone();
    router.push("/");
  };

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const outcome = decideHelperSave(fields, { emailRequired: emailLive, personFirstNameShown: emailLive });
    setSaveFailed(false);
    if (outcome.kind === "invalid") {
      setError({ name: outcome.nameMissing, email: outcome.emailBad, firstNameOnly: outcome.firstNameOnly });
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
    // Design review F14 (A-O2): during a save Skip stays enabled, so the person never sees two
    // dead buttons, but it does nothing: the save is already on its way to the same place (My
    // calls), and a failed save must still show its error here. No new words are needed.
    if (busy) return;
    finish();
  };

  // Design review F9 (H2, A-O2): while saving, Save is disabled and aria-busy, keeps its words
  // and its box, and shows a busy bar (welcome.module.css). Success opens My calls; a failure
  // re-enables it with SAVE_ERROR in its alert.
  const actionButtons = editMode ? (
    <button
      ref={saveRef}
      type="submit"
      className={styles.primaryBtn}
      disabled={!loaded || busy}
      aria-busy={busy}
      data-testid="welcome-save"
    >
      {w.saveChanges}
    </button>
  ) : (
    <>
      <button
        ref={saveRef}
        type="submit"
        className={styles.primaryBtn}
        disabled={busy}
        aria-busy={busy}
        data-testid="welcome-save"
      >
        {w.saveAndContinue}
      </button>
      {/* Slice 32 (#88): on a phone only "Skip for now" is pinned; on wider screens the dock
          takes no box of its own and Skip sits beside Save as before. */}
      <span ref={actionsRef} className={styles.skipDock}>
        <button type="button" className={`text-button ${styles.secondaryBtn}`} onClick={onSkip}>
          {w.skip}
        </button>
      </span>
    </>
  );

  return (
    <div className={styles.welcomeRoot}>
      <div className={styles.welcomeScroll}>
        <h1 className={styles.title}>{w.title}</h1>

        <form onSubmit={onSubmit} noValidate aria-busy={!loaded || busy} data-testid="helper-form" className={styles.columns}>
          <div className={styles.primaryColumn}>
            <section className={styles.howSection}>
              <h2 className={styles.sectionTitle}>{w.howTitle}</h2>
              <ol className={styles.steps} data-testid="how-it-works">
                <li className={styles.stepRow}>
                  <span className={styles.stepBadge} aria-hidden="true" />
                  <span className={styles.stepText}>{w.steps.speaker}</span>
                </li>
                <li className={styles.stepRow}>
                  <span className={styles.stepBadge} aria-hidden="true" />
                  <span className={styles.stepText}>
                    {w.steps.press.before}
                    <b>{w.steps.press.bold}</b>
                    {w.steps.press.after}
                  </span>
                </li>
                <li className={styles.stepRow}>
                  <span className={styles.stepBadge} aria-hidden="true" />
                  <span className={styles.stepText}>{w.steps.notes}</span>
                </li>
              </ol>
            </section>

            <section className={styles.goodToKnow}>
              <h2 className={styles.sectionTitle}>{w.goodToKnowTitle}</h2>
              <ul className={styles.notes} data-testid="good-to-know">
                <li>{w.goodToKnow.sent}</li>
                <li className={styles.storageWide}>{w.goodToKnow.storageWide}</li>
                <li className={styles.storagePhone}>{w.goodToKnow.storagePhone}</li>
                <li>{w.goodToKnow.mistakes}</li>
              </ul>
            </section>

            <section className={styles.sayThisCard} aria-labelledby={sayThisHeadingId} data-testid="say-this-card">
              <div className={styles.sayThisBadge} aria-hidden="true">
                <SayThisIcon />
              </div>
              <div className={styles.sayThisBody}>
                <h2 id={sayThisHeadingId} className={styles.sayThisTitle}>
                  {w.sayThisTitle}
                </h2>
                <p className={styles.sayThisQuote} data-testid="say-this-quote">
                  {t.format.quoteOpen}
                  {(() => {
                    const line = t.listening.advice.recordingLine;
                    const cut = line.lastIndexOf(" ");
                    return (
                      <>
                        {line.slice(0, cut)}{" "}
                        <span className={styles.keepTogether}>
                          {line.slice(cut + 1)}
                          {t.format.quoteClose}
                        </span>
                      </>
                    );
                  })()}
                </p>
                <p className={styles.sayThisNote}>{w.sayThisNote}</p>
              </div>
            </section>

            {/* Issue 233 (Arshan pass A, O1): the sample call link comes before the optional helper card.
                Same link and string as My calls' empty state; no new words. */}
            {!editMode ? (
              <p className={styles.sampleRow}>
                <Link href="/demo" className="text-link" data-testid="try-sample-call" onClick={() => primeDemoAudio()}>
                  {t.myCalls.trySample}
                </Link>
              </p>
            ) : null}
          </div>

          <section className={styles.helperCard}>
            {emailLive ? (
              <>
                <h2 className={styles.helperTitle}>
                  {w.helperTitleLive} <span className={styles.helperTitleOptional}>{w.optional}</span>
                </h2>
                <p className={styles.intro}>{w.helperIntroLive}</p>
              </>
            ) : (
              <>
                <h2 className={styles.helperTitle}>
                  {w.helperTitleOff} <span className={styles.helperTitleOptional}>{w.optional}</span>
                </h2>
                <p className={styles.intro}>{w.helperIntroOff}</p>
              </>
            )}

            <div className={styles.field} ref={nameFieldRef}>
              <label htmlFor={nameId}>{w.nameLabel}</label>
              <p id={nameHintId} className={styles.hint} data-hint>
                {HINTS.name}
              </p>
              <input
                id={nameId}
                ref={nameRef}
                name="name"
                type="text"
                autoComplete="off"
                value={fields.name}
                disabled={!loaded}
                aria-invalid={error?.name ? "true" : "false"}
                aria-describedby={describedBy(nameHintId, error?.name && nameErrorId)}
                onChange={(event) => update("name")(event.target.value)}
              />
              {error?.name ? (
                <p id={nameErrorId} className={styles.fieldError} role="alert" data-testid="name-error">
                  {w.nameError}
                </p>
              ) : null}
            </div>

            <div className={styles.field} ref={emailFieldRef}>
              <label htmlFor={emailId}>{emailLive ? w.emailLabel : w.emailLabelOptional}</label>
              <p id={emailHintId} className={styles.hint} data-hint>
                {HINTS.email}
              </p>
              <input
                id={emailId}
                ref={emailRef}
                name="email"
                type="email"
                autoComplete="off"
                inputMode="email"
                value={fields.email}
                disabled={!loaded}
                aria-invalid={error?.email ? "true" : "false"}
                aria-describedby={describedBy(emailHintId, error?.email && errorId)}
                onChange={(event) => update("email")(event.target.value)}
              />
              {error?.email ? (
                <p id={errorId} className={styles.fieldError} role="alert" data-testid="email-error">
                  {w.emailError}
                </p>
              ) : null}
            </div>

            <div className={styles.field}>
              <label htmlFor={phoneId}>{w.phoneLabel}</label>
              <p id={phoneHintId} className={styles.hint} data-hint>
                {HINTS.phone}
              </p>
              <input
                id={phoneId}
                name="phone"
                type="tel"
                autoComplete="off"
                inputMode="tel"
                aria-describedby={describedBy(phoneHintId)}
                value={fields.phone}
                disabled={!loaded}
                onChange={(event) => update("phone")(event.target.value)}
              />
            </div>

            {emailLive ? (
              <div className={styles.field}>
                <label htmlFor={personNameId}>{w.personFirstNameLabel}</label>
                <p id={personNameHintId} className={styles.hint} data-hint>
                  {HINTS.personFirstName}
                </p>
                <input
                  id={personNameId}
                  name="personFirstName"
                  type="text"
                  autoComplete="given-name"
                  maxLength={PERSON_FIRST_NAME_MAX}
                  value={fields.personFirstName}
                  disabled={!loaded}
                  aria-invalid={error?.firstNameOnly ? "true" : "false"}
                  aria-describedby={describedBy(personNameHintId, error?.firstNameOnly && personNameErrorId)}
                  data-testid="person-first-name"
                  onChange={(event) => update("personFirstName")(event.target.value)}
                />
                {error?.firstNameOnly ? (
                  <p id={personNameErrorId} className={styles.fieldError} role="alert" data-testid="person-first-name-error">
                    {w.firstNameOnlyError}
                  </p>
                ) : null}
              </div>
            ) : null}

            {saveFailed ? (
              <p className={styles.fieldError} role="alert" data-testid="save-error" ref={saveErrorRef}>
                {w.saveError}
              </p>
            ) : null}

            <div
              className={styles.welcomeActions}
              role="group"
              aria-label={w.actionsLabel}
              data-testid="welcome-actions"
            >
              {actionButtons}
            </div>
          </section>
        </form>
      </div>
    </div>
  );
}