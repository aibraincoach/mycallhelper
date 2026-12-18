"use client";

import { useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { readSummaryAloud } from "@/lib/call/read-aloud";
import { formatCallFacts } from "@/lib/calls/format-facts";
import { HelperEmailStatus } from "@/components/HelperEmailStatus";
import { CallNotFound } from "./CallNotFound";
import { EMAIL_PATTERN } from "@/lib/helper";
import {
  SUMMARY_SEND_FAILED,
  SUMMARY_SENDING,
  SUMMARY_SEND_LABEL,
  useHelperEmailLive,
  summaryEmailedLine,
} from "@/lib/helper-email/display";
import { sendHelperEmailForCall } from "@/lib/helper-email/send-from-call";
import {
  applySummary,
  deleteCall,
  getCall,
  getHelper,
  markSummaryFailed,
  setCallTitle,
  setTodoChecked,
  type CallRecord,
  type HelperRecord,
} from "@/lib/db";
import { requestSummary } from "@/lib/summary/client";
import {
  EVERYTHING_SAID_TAB,
  NOTHING_HEARD,
  SAVE_CHANGES,
  SAVE_FAILED,
  SHOW_EVERYTHING_SAID,
  SUMMARY_FAILED,
  WRITING_SUMMARY,
  shownVerdict,
  todoItems,
  verdictCopy,
} from "@/lib/summary/display";
import styles from "./call-summary.module.css";

type Tab = "summary" | "full";

function StopVerdictIcon() {
  return (
    <svg
      className={styles.verdictIcon}
      aria-hidden
      width="44"
      height="44"
      viewBox="0 0 24 24"
      style={{ fill: "var(--color-stop-mark)" }}
    >
      <path d="M8 2h8l6 6v8l-6 6H8l-6-6V8z" />
      <path d="M8 12h8" style={{ stroke: "var(--color-on-brand)" }} strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function CallScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const writingParam = params.get("writing") === "1";

  const [call, setCall] = useState<CallRecord | null | undefined>(undefined);
  const [helper, setHelper] = useState<HelperRecord | null | undefined>(undefined);
  const emailLive = useHelperEmailLive();
  const [emailSending, setEmailSending] = useState(false);
  const [tab, setTab] = useState<Tab>("summary");
  const [writing, setWriting] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [reading, setReading] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const summaryStarted = useRef(false);
  const stopReadingRef = useRef<(() => void) | null>(null);
  const fullTabRef = useRef<HTMLButtonElement>(null);
  // Slice 52 F4: saving a new name, and a failed save (the input stays, the error under it).
  const [titleSaving, setTitleSaving] = useState(false);
  const [titleError, setTitleError] = useState(false);
  const titleErrorId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const changeNameRef = useRef<HTMLButtonElement>(null);
  const saveTitleRef = useRef<HTMLButtonElement>(null);
  // Slice 52 F5: focus goes to the sent line, or back to the Email button after a failure.
  const emailButtonRef = useRef<HTMLButtonElement>(null);
  const emailSentRef = useRef<HTMLSpanElement>(null);
  // Slice 52 F12: a to-do tick that could not be saved (it is reverted and this says so).
  const [todoError, setTodoError] = useState(false);
  // Slice 52 F6 and F12: deleting, and a delete that failed (the dialog stays open).
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const deleteTextId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Slice 25 (issue 104) and slice 52 F6: the delete confirm takes focus on "Keep it"; Escape or
  // "Keep it" closes it and focus goes back to "Delete this call". Same refs as slice 25.
  const deleteRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  // Slice 52: an element that should take focus once it is on screen (after the render that mounts it).
  const focusNext = useRef<RefObject<HTMLElement | null> | null>(null);
  useEffect(() => {
    const target = focusNext.current?.current;
    if (!target) return;
    focusNext.current = null;
    target.focus();
  });
  useEffect(() => {
    if (!showDeleteConfirm) return;
    const dialog = dialogRef.current;
    // F6: a real modal (focus trapped, the page behind inert, centred on screen at any text size).
    if (dialog && !dialog.open) dialog.showModal();
    keepRef.current?.focus();
  }, [showDeleteConfirm]);
  const closeDeleteConfirm = () => {
    if (deleting) return;
    dialogRef.current?.close();
    setShowDeleteConfirm(false);
    setDeleteError(false);
    focusNext.current = deleteRef;
  };
  // F13: when the summary replaces "Writing your summary…", focus goes to its title.
  const shownWritingRef = useRef(false);

  const refresh = useCallback(async (callId: string) => {
    const record = await getCall(callId);
    setCall(record ?? null);
    return record;
  }, []);

  useEffect(() => {
    if (!id) {
      setCall(null);
      return;
    }
    void refresh(id);
    void getHelper().then((h) => setHelper(h ?? null));
  }, [id, refresh]);

  useEffect(() => {
    return () => {
      stopReadingRef.current?.();
    };
  }, []);

  useEffect(() => {
    if (!id || !writingParam || summaryStarted.current || call === undefined || call === null) return;
    summaryStarted.current = true;
    setWriting(true);
    (async () => {
      const record = call ?? (await refresh(id));
      if (!record?.fullText.trim()) {
        await markSummaryFailed(id);
        setWriting(false);
        router.replace(`/call?id=${encodeURIComponent(id)}`);
        await refresh(id);
        return;
      }
      const inCallVerdict = record.verdict;
      const result = await requestSummary(record.fullText);
      if (result.ok) {
        await applySummary(
          id,
          {
            title: result.title,
            about: result.about,
            verdict: result.verdict,
            reasons: result.reasons,
            todo: result.todo,
          },
          inCallVerdict,
        );
      } else {
        await markSummaryFailed(id);
      }
      setWriting(false);
      router.replace(`/call?id=${encodeURIComponent(id)}`);
      await refresh(id);
    })();
  }, [call, id, refresh, router, writingParam]);

  // F4: leave the name editor; focus goes back to "Change name" unless the person moved it elsewhere.
  const endTitleEdit = (refocus: boolean) => {
    setEditingTitle(false);
    setTitleError(false);
    if (refocus) focusNext.current = changeNameRef;
  };

  const saveTitle = async () => {
    if (titleSaving) return;
    // An empty name keeps the old one (as before slice 52).
    if (!id || !titleDraft.trim()) {
      endTitleEdit(true);
      return;
    }
    setTitleSaving(true);
    setTitleError(false);
    try {
      await setCallTitle(id, titleDraft);
    } catch {
      setTitleSaving(false);
      setTitleError(true);
      return;
    }
    setTitleSaving(false);
    setCall((c) => (c ? { ...c, title: titleDraft.trim() } : c));
    endTitleEdit(true);
  };

  const toggleReadAloud = () => {
    if (reading) {
      stopReadingRef.current?.();
      stopReadingRef.current = null;
      setReading(false);
      return;
    }
    if (!call) return;
    // #76: back to "Read aloud" when speech ends, fails or is cancelled. Only
    // the current reading may reset it (a cancelled earlier one fires late).
    const stop = readSummaryAloud(call, () => {
      if (stopReadingRef.current !== stop) return;
      stopReadingRef.current = null;
      setReading(false);
    });
    stopReadingRef.current = stop;
    setReading(true);
  };

  const confirmDelete = async () => {
    if (!id || deleting) return;
    setDeleting(true);
    setDeleteError(false);
    try {
      await deleteCall(id);
    } catch {
      // F12: the call is still there; the dialog stays open and says so.
      setDeleting(false);
      setDeleteError(true);
      return;
    }
    // F6: replace, so Back never lands on the deleted call.
    router.replace("/");
  };

  const toggleTodo = async (callId: string, item: string, checked: boolean) => {
    setTodoError(false);
    setCall((c) => (c ? { ...c, todoStates: { ...c.todoStates, [item]: checked } } : c));
    try {
      await setTodoChecked(callId, item, checked);
    } catch {
      // F12: the tick wasn't saved, so the box goes back and the error says so.
      setCall((c) => (c ? { ...c, todoStates: { ...c.todoStates, [item]: !checked } } : c));
      setTodoError(true);
    }
  };

  const sendSummaryEmail = async () => {
    if (!call || !helper || emailSending || call.helperEmailedAt) return;
    if (!helper.email?.trim() || !EMAIL_PATTERN.test(helper.email.trim())) return;
    setEmailSending(true);
    const result = await sendHelperEmailForCall(call, helper, "summary");
    setEmailSending(false);
    // F5: the button that had focus goes away when sent; focus the sent line, or the button again.
    focusNext.current = result === "sent" ? emailSentRef : emailButtonRef;
  };

  const showWriting =
    !!call && helper !== undefined && (writing || (writingParam && !call.title && !call.summaryFailed));
  useEffect(() => {
    if (showWriting) {
      shownWritingRef.current = true;
      return;
    }
    if (shownWritingRef.current && call) {
      shownWritingRef.current = false;
      titleRef.current?.focus();
    }
  }, [showWriting, call]);

  // No id, or an id this device doesn't have: say so at once (the helper record isn't needed).
  if (!id || call === null) return <CallNotFound />;
  if (call === undefined || helper === undefined) return null;

  if (showWriting) {
    return (
      // F13: a status region, so "Writing your summary…" is announced when it appears.
      <div className={styles.writing} data-testid="call-writing" role="status">
        <p>{WRITING_SUMMARY}</p>
        <p className="spinner" aria-hidden data-testid="summary-spinner">
          …
        </p>
      </div>
    );
  }

  const showFailureBanner = call.summaryFailed || (!call.title && call.fullText.length > 0);
  const nothingHeard = !call.fullText.trim();
  // #85: one shown verdict for the card, the list, read-aloud and the email.
  const shown = shownVerdict(call);
  const verdict = verdictCopy(call);
  const showWarnings = shown !== "ok" && call.reasons.length > 0;
  const todos = todoItems(call);
  const helperName = helper?.name?.trim() || "your helper";
  const helperCanEmail = !!helper?.email?.trim() && EMAIL_PATTERN.test(helper.email.trim());
  const summaryEmailSent = !!call.helperEmailedAt;
  const showSummaryEmailRetry = helperCanEmail && !summaryEmailSent && call.helperEmailFailed;

  return (
    <div className={styles.summary} data-testid="call-summary">
      {showFailureBanner ? (
        <div className={`${styles.failed} ${styles.failedCard}`} data-testid="summary-failed-card">
          <p className={styles.failedText} data-testid="summary-failed">
            {nothingHeard ? NOTHING_HEARD : SUMMARY_FAILED}
          </p>
          {!nothingHeard && tab === "summary" ? (
            // #77 R4 (design/failed-summary): the words stay on their own tab.
            <button
              type="button"
              className={styles.failedShow}
              data-testid="show-everything-said"
              onClick={() => {
                setTab("full");
                window.scrollTo(0, 0);
                // The button goes away with the tab change: put keyboard focus on the tab it opened.
                fullTabRef.current?.focus({ preventScroll: true });
              }}
            >
              {SHOW_EVERYTHING_SAID}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={styles.titleRow}>
        {editingTitle ? (
          <>
            <input
              className={styles.titleInput}
              data-testid="call-title-input"
              value={titleDraft}
              onChange={(e) => {
                setTitleDraft(e.target.value);
                setTitleError(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void saveTitle();
                if (e.key === "Escape") {
                  // F4: Escape cancels and the old name stays.
                  e.preventDefault();
                  endTitleEdit(true);
                }
              }}
              onBlur={(e) => {
                // F4: tapping away with the name unchanged cancels; a changed name waits for Save.
                if (e.relatedTarget && e.relatedTarget === saveTitleRef.current) return;
                if (titleDraft.trim() === (call.title || "Call") && !titleSaving) endTitleEdit(false);
              }}
              aria-label="Call name"
              aria-invalid={titleError || undefined}
              aria-describedby={titleError ? titleErrorId : undefined}
              autoFocus
            />
            <button
              type="button"
              ref={saveTitleRef}
              className={`button button-primary ${styles.saveTitle}`}
              data-testid="call-title-save"
              disabled={!titleDraft.trim()}
              aria-busy={titleSaving || undefined}
              onClick={() => void saveTitle()}
            >
              {SAVE_CHANGES}
            </button>
            {titleError ? (
              <p id={titleErrorId} className={styles.saveError} role="alert" data-testid="call-title-error">
                {SAVE_FAILED}
              </p>
            ) : null}
          </>
        ) : (
          <h1 className={styles.title} data-testid="call-title" ref={titleRef} tabIndex={-1}>
            {call.title || "Call"}
          </h1>
        )}
        {!editingTitle ? (
          <button
            type="button"
            ref={changeNameRef}
            className={styles.changeName}
            data-testid="change-name"
            onClick={() => {
              setTitleDraft(call.title || "Call");
              setTitleError(false);
              setEditingTitle(true);
            }}
          >
            Change name
          </button>
        ) : null}
      </div>

      <p className={styles.facts} data-testid="call-facts">
        {formatCallFacts(call.startTime, call.length)}
      </p>

      <div className={styles.toolbar}>
        <button type="button" className={styles.readAloud} data-testid="read-aloud" onClick={() => toggleReadAloud()}>
          {reading ? "Stop reading" : "Read aloud"}
        </button>
        {helperCanEmail && (summaryEmailSent || emailLive) ? (
          // F5: one polite status region around the email area, so Sending, Emailed and the
          // failure are each announced (with today's words; nothing new is said).
          <span className={styles.emailArea} role="status" data-testid="email-helper-live">
        {helperCanEmail && summaryEmailSent ? (
          <HelperEmailStatus testId="email-helper-status" ref={emailSentRef}>
            {summaryEmailedLine(helperName, call.helperEmailedAt!)}
          </HelperEmailStatus>
        ) : null}
        {helperCanEmail && !summaryEmailSent && emailLive ? (
          <button
            type="button"
            ref={emailButtonRef}
            className={styles.emailHelper}
            data-testid="email-helper"
            disabled={emailSending}
            onClick={() => {
              void (async () => {
                await sendSummaryEmail();
                if (id) await refresh(id);
              })();
            }}
          >
            {emailSending ? SUMMARY_SENDING : showSummaryEmailRetry ? SUMMARY_SEND_FAILED : SUMMARY_SEND_LABEL(helperName)}
          </button>
        ) : null}
          </span>
        ) : null}
      </div>

      <div role="tablist" aria-label="What to show" className={styles.tabs}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "summary"}
          className={tab === "summary" ? `${styles.tab} ${styles.tabActive}` : styles.tab}
          onClick={() => setTab("summary")}
        >
          Summary
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "full"}
          ref={fullTabRef}
          className={tab === "full" ? `${styles.tab} ${styles.tabActive}` : styles.tab}
          onClick={() => setTab("full")}
        >
          {EVERYTHING_SAID_TAB}
        </button>
      </div>

      {tab === "full" ? (
        <p className={styles.fullText} data-testid="saved-full-text">
          {call.fullText}
        </p>
      ) : (
        <>
          <section className={styles.verdictCard} data-verdict={shown} data-testid="verdict-card">
            {shown === "stop" ? <StopVerdictIcon /> : null}
            <div className={styles.verdictText}>
              <h2 className={styles.verdictHeading}>{verdict.heading}</h2>
              <p className={styles.verdictBody}>{verdict.body}</p>
              {shown === "stop" && call.hungUp && verdict.hungUpExtra ? (
                <p className={styles.hungUp} data-testid="hung-up-well-done">
                  {verdict.hungUpExtra}
                </p>
              ) : null}
            </div>
          </section>
          {call.about.length ? (
            <section className={styles.section}>
              <h2>What the call was about</h2>
              <ul>
                {call.about.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {showWarnings ? (
            <section className={styles.section}>
              <h2>Warning signs I heard</h2>
              <ul className={styles.warningsList}>
                {call.reasons.map((r) => (
                  <li key={`${r.quote}-${r.why}`}>
                    <span className={styles.reasonQuote}>&ldquo;{r.quote}&rdquo;</span>: {r.why}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {todos.length ? (
            <section className={styles.section}>
              <h2>What to do next</h2>
              <ul className={styles.todoList}>
                {todos.map((item) => (
                  <li key={item}>
                    <label>
                      <input
                        type="checkbox"
                        checked={call.todoStates[item] ?? false}
                        onChange={(e) => void toggleTodo(call.id, item, e.target.checked)}
                      />
                      <span className={styles.todoText}>{item}</span>
                    </label>
                  </li>
                ))}
              </ul>
              {todoError ? (
                <p className={styles.saveError} role="alert" data-testid="todo-error">
                  {SAVE_FAILED}
                </p>
              ) : null}
            </section>
          ) : null}
        </>
      )}

      <div className={styles.footer} data-testid="call-actions">
        <button
          type="button"
          className={styles.deleteCall}
          data-testid="delete-call"
          ref={deleteRef}
          onClick={() => setShowDeleteConfirm(true)}
        >
          Delete this call
        </button>
      </div>

      {showDeleteConfirm ? (
        <dialog
          ref={dialogRef}
          className={styles.deleteDialog}
          data-testid="delete-dialog"
          aria-labelledby={deleteTextId}
          onCancel={(e) => {
            // F6: Escape is "Keep it" (and focus goes back to "Delete this call").
            e.preventDefault();
            closeDeleteConfirm();
          }}
        >
          <p id={deleteTextId}>Delete this call? You can&apos;t undo this.</p>
          {deleteError ? (
            <p className={styles.saveError} role="alert" data-testid="delete-error">
              {SAVE_FAILED}
            </p>
          ) : null}
          <div className={styles.deleteDialogActions}>
            <button
              type="button"
              className={styles.deleteCall}
              data-testid="delete-confirm"
              aria-busy={deleting || undefined}
              onClick={() => void confirmDelete()}
            >
              Delete
            </button>
            <button
              type="button"
              className={styles.deleteKeep}
              data-testid="delete-keep"
              ref={keepRef}
              onClick={closeDeleteConfirm}
            >
              Keep it
            </button>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}