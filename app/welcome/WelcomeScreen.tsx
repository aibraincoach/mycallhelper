"use client";

import Link from "next/link";
import { useHelperEmailLive } from "@/lib/helper-email/display";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { clearHelper, getHelper, saveHelperPreservingConsent } from "@/lib/db";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { clampHelperName, decideHelperSave, type HelperFields } from "@/lib/helper";
import { useT } from "@/lib/i18n/react";
import { PERSON_FIRST_NAME_MAX } from "@/lib/helper-email/person-name";
import { ensureHelperInvite } from "@/lib/helper-email/consent-client";
import { MoreBelow } from "@/components/MoreBelow";
import { Onboarding } from "./Onboarding";
import styles from "./welcome.module.css";

// The words are in lib/i18n/en.ts (welcome). Slice 35 (review of PR 133): a save
// with no name says so on the name box (welcome.nameError).
/** aria-describedby from the ids that apply (hint first, then the error). */
const describedBy = (...ids: Array<string | false | undefined>) => ids.filter(Boolean).join(" ") || undefined;

/** The "More below" pill at its largest, with its gap; one line of the opening text at 100%. */
const PILL_ROOM_PX = 56;
/** The transparent edge of the fade above the pill. */
const PILL_FADE_PX = 24;
const WHY_LINE_PX = 18 * 1.35;

type Fields = Required<HelperFields>;
const EMPTY: Fields = { name: "", email: "", phone: "", personFirstName: "" };

export function WelcomeScreen({ editMode = false }: { editMode?: boolean } = {}) {
  const t = useT();
  const w = t.welcome;
  const HINTS = w.hints;
  const router = useRouter();
  const emailLive = useHelperEmailLive();

  const [fields, setFields] = useState<Fields>(EMPTY);
  const [loaded, setLoaded] = useState(!editMode);
  /** Issue 390: the saved helper could not be read. Empty Save must not delete it. */
  const [unreadable, setUnreadable] = useState(false);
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

  const nameRef = useRef<HTMLInputElement>(null);
  const nameFieldRef = useRef<HTMLDivElement>(null);
  const firstNameErrorRef = useRef<HTMLParagraphElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const emailFieldRef = useRef<HTMLDivElement>(null);
  const saveErrorRef = useRef<HTMLParagraphElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const formEndRef = useRef<HTMLSpanElement>(null);
  /** Height of the pinned bar; 0 where it follows the form instead. */
  const [dockH, setDockH] = useState<number | null>(null);

  useEffect(() => {
    const dock = actionsRef.current;
    if (!dock) return;
    const root = document.documentElement;
    const publish = () => {
      // Issue 375, the designer's rule: pinned, unless fewer than three lines would show above the
      // pill. clientHeight, not innerHeight: a phone's own bars sliding away is not a new screen.
      delete dock.dataset.dock;
      const height = dock.getBoundingClientRect().height;
      const css = getComputedStyle(root);
      const scale = parseFloat(css.getPropertyValue("--text-scale")) || 1;
      const room = root.clientHeight - (parseFloat(css.scrollPaddingTop) || 0) - height - PILL_ROOM_PX;
      const firstNameError = firstNameErrorRef.current;
      const name = nameRef.current;
      // Issue 534: the box and its explanation need room above the full fade.
      const validationRoom = firstNameError && name
        ? firstNameError.getBoundingClientRect().bottom - name.getBoundingClientRect().top + PILL_FADE_PX
        : 0;
      const pinned = room >= Math.max(3 * WHY_LINE_PX * scale, validationRoom);
      if (!pinned) dock.dataset.dock = "flow";
      root.style.setProperty("--welcome-dock-h", pinned ? `${height}px` : "0px");
      root.classList.toggle("welcome-dock-active", pinned);
      setDockH(pinned ? height : 0);
    };
    const measure = () => {
      const message = firstNameErrorRef.current;
      const name = nameRef.current;
      if (message && name) {
        // Measure the usual size against the room with Save in flow. Only shrink
        // if even that room cannot hold the box and the complete message.
        delete message.dataset.compact;
        const top = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
        const room = root.clientHeight - top - PILL_ROOM_PX - PILL_FADE_PX;
        if (message.getBoundingClientRect().bottom - name.getBoundingClientRect().top > room) {
          message.dataset.compact = "true";
        }
      }
      publish();
    };
    measure();
    const observer = new ResizeObserver(publish);
    observer.observe(dock);
    window.addEventListener("resize", measure);
    const settings = new MutationObserver(measure);
    settings.observe(root, { attributes: true, attributeFilter: ["data-text-step"] });
    return () => {
      observer.disconnect();
      settings.disconnect();
      window.removeEventListener("resize", measure);
      root.classList.remove("welcome-dock-active");
      root.style.removeProperty("--welcome-dock-h");
    };
  }, [editMode, error]);

  useEffect(() => {
    if (!error) return;
    // The first flagged box takes focus; a first name alone sends focus to "Their name", the first empty helper box.
    // Issue 534: the first-name-only message sits under Their name, so the empty box and the message can both be in view.
    const [field, input] = error.name || error.firstNameOnly ? [nameFieldRef, nameRef] : [emailFieldRef, emailRef];
    if (error.firstNameOnly && field.current && input.current && firstNameErrorRef.current) {
      const root = document.documentElement;
      const top = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
      const dock = actionsRef.current;
      const dockHeight = dock && dock.dataset.dock !== "flow" ? dock.getBoundingClientRect().height : 0;
      const bottom = root.clientHeight - dockHeight - PILL_ROOM_PX - PILL_FADE_PX;
      // Start with the label, moving up only as far as the complete message requires.
      const fieldTop = field.current.getBoundingClientRect().top;
      const messageBottom = firstNameErrorRef.current.getBoundingClientRect().bottom;
      window.scrollBy({ top: Math.max(Math.floor(fieldTop - top), Math.ceil(messageBottom - bottom)), behavior: "instant" });
      input.current.focus({ preventScroll: true });
      return;
    }
    field.current?.scrollIntoView({ block: "nearest" });
    // At large text the field can be taller than the room above the bar: what went wrong comes first.
    field.current?.querySelector('[role="alert"]')?.scrollIntoView({ block: "nearest" });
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
        if (cancelled) return;
        // Keep the stored helper. Enable the boxes so they can be added again.
        setUnreadable(true);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [editMode]);

  const update = (key: keyof Fields) => (value: string) => {
    // Issue 233 / 479: preserve whole code points at the helper-email name limit.
    const next = key === "name" ? clampHelperName(value) : value;
    setFields((current) => ({ ...current, [key]: next }));
    if (error) setError(null);
    if (saveFailed) setSaveFailed(false);
  };

  const finish = () => {
    // Always mark the first visit done: saving the person form (edit mode) lands on My calls,
    // which would otherwise bounce back to Welcome when the form was opened before any skip.
    markFirstVisitDone();
    router.push("/my-calls");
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
    // Issue 390: while the saved helper could not be read, Save stays off until
    // both name and email are filled, and an empty Save never deletes.
    if (unreadable && outcome.kind !== "save") return;
    if (unreadable && (!fields.name.trim() || !fields.email.trim())) return;
    setBusy(true);
    try {
      if (outcome.kind === "save") {
        // Round 2.4: the same address keeps the stored answer; a new one starts clean.
        await saveHelperPreservingConsent(outcome.helper);
        // Issue 328 PR (2): invite after a good Save with a new or changed
        // email. Fire and forget: saving never waits on it and never fails
        // because of it.
        void ensureHelperInvite();
      } else if (editMode && !unreadable) {
        await clearHelper();
      }
    } catch {
      setBusy(false);
      setSaveFailed(true);
      return;
    }
    finish();
  };

  return (
    <div className={styles.welcomeRoot}>
      <div className={styles.welcomeScroll}>
        {editMode ? (
          <div className={styles.editWrap}>
            <h1 className={styles.title}>{w.personTitle}</h1>
            <p className={styles.personWhy}>{emailLive ? w.helperIntroLive : w.helperIntroOff}</p>
            <form
              onSubmit={onSubmit}
              noValidate
              aria-busy={!loaded || busy}
              data-testid="helper-form"
              className={styles.editForm}
            >
              <section className={styles.editFields}>
              {unreadable ? (
                <p className={styles.unreadableCard} data-testid="helper-unreadable">
                  {w.unreadable}
                </p>
              ) : null}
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
                  aria-invalid={error?.name || error?.firstNameOnly ? "true" : "false"}
                  aria-describedby={describedBy(
                    nameHintId,
                    error?.name && nameErrorId,
                    error?.firstNameOnly && personNameErrorId,
                  )}
                  onChange={(event) => update("name")(event.target.value)}
                />
                {error?.name ? (
                  <p id={nameErrorId} className={styles.fieldError} role="alert" data-testid="name-error">
                    {w.nameError}
                  </p>
                ) : null}
                {error?.firstNameOnly ? (
                  <p id={personNameErrorId} ref={firstNameErrorRef} className={styles.fieldError} data-pill-keep role="alert" data-testid="person-first-name-error">
                    {w.firstNameOnlyError}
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
                    aria-describedby={describedBy(personNameHintId)}
                    data-testid="person-first-name"
                    onChange={(event) => update("personFirstName")(event.target.value)}
                  />
                </div>
              ) : null}

              {saveFailed ? (
                <p className={styles.fieldError} role="alert" data-testid="save-error" ref={saveErrorRef}>
                  {w.saveError}
                </p>
              ) : null}
              <span ref={formEndRef} className={styles.formEnd} aria-hidden="true" />
              </section>

              {dockH === null ? null : dockH > 0 ? (
                <MoreBelow key="pinned" target={formEndRef} dock={dockH} />
              ) : (
                <MoreBelow key="flow" target={saveRef} />
              )}

              <div
                className={styles.welcomeActions}
                role="group"
                aria-label={w.actionsLabel}
                data-testid="welcome-actions"
                ref={actionsRef}
              >
                <button
                  ref={saveRef}
                  type="submit"
                  className={styles.primaryBtn}
                  disabled={!loaded || busy || (unreadable && (!fields.name.trim() || !fields.email.trim()))}
                  aria-busy={busy}
                  data-testid="welcome-save"
                >
                  {w.save}
                </button>
                <Link
                  href="/my-calls"
                  className={styles.notNow}
                  data-testid="welcome-not-now"
                  onClick={(event) => {
                    // F14: during a save "Not now" stays enabled but does nothing: the save is
                    // already on its way to the same place, and a failed save still shows here.
                    if (busy) {
                      event.preventDefault();
                      return;
                    }
                    markFirstVisitDone();
                  }}
                >
                  {w.notNow}
                </Link>
              </div>
            </form>
          </div>
        ) : (
          <Onboarding />
        )}
      </div>
    </div>
  );
}
