"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { readSummaryAloud } from "@/lib/call/read-aloud";
import { formatCallFacts } from "@/lib/calls/format-facts";
import { HelperEmailStatus } from "@/components/HelperEmailStatus";
import { EMAIL_PATTERN } from "@/lib/helper";
import {
  SUMMARY_SEND_FAILED,
  SUMMARY_SENDING,
  SUMMARY_SEND_LABEL,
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
import { NOTHING_HEARD, SHOW_EVERYTHING_SAID, SUMMARY_FAILED, WRITING_SUMMARY, shownVerdict, todoItems, verdictCopy } from "@/lib/summary/display";
import styles from "./call-summary.module.css";

type Tab = "summary" | "full";

// Slice 41 step 2b (G2): one icon per verdict, 32px at 100%, in the verdict's colour:
// a check (no warning signs), the Be careful triangle (as on the listening card), the STOP octagon.
function VerdictIcon({ verdict }: { verdict: "ok" | "careful" | "stop" }) {
  if (verdict === "ok") {
    return (
      <svg className={styles.verdictIcon} aria-hidden viewBox="0 0 24 24" fill="none" style={{ stroke: "var(--color-ok-strong)" }} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10" strokeWidth="2.4" />
        <path d="M7.5 12.5l3 3 6-6.5" />
      </svg>
    );
  }
  if (verdict === "careful") {
    return (
      <svg className={styles.verdictIcon} aria-hidden viewBox="0 0 24 24">
        <path d="M12 2.5l10.5 18.5H1.5z" style={{ fill: "var(--color-careful-text)" }} />
        <path d="M12 9.5v5" style={{ stroke: "var(--color-surface)" }} strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="12" cy="17.6" r="1.4" style={{ fill: "var(--color-surface)" }} />
      </svg>
    );
  }
  return (
    <svg className={styles.verdictIcon} aria-hidden viewBox="0 0 24 24" style={{ fill: "var(--color-stop-mark)" }}>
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

  const saveTitle = async () => {
    if (!id || !titleDraft.trim()) {
      setEditingTitle(false);
      return;
    }
    await setCallTitle(id, titleDraft);
    setCall((c) => (c ? { ...c, title: titleDraft.trim() } : c));
    setEditingTitle(false);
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
    if (!id) return;
    await deleteCall(id);
    router.push("/");
  };

  const sendSummaryEmail = async () => {
    if (!call || !helper || emailSending || call.helperEmailedAt) return;
    if (!helper.email?.trim() || !EMAIL_PATTERN.test(helper.email.trim())) return;
    setEmailSending(true);
    await sendHelperEmailForCall(call, helper, "summary");
    setEmailSending(false);
  };

  if (call === undefined || helper === undefined) return null;
  if (!id || call === null) {
    return <p>Call not found.</p>;
  }

  if (writing || (writingParam && !call.title && !call.summaryFailed)) {
    return (
      <div className={styles.writing} data-testid="call-writing">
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
          <input
            className={styles.titleInput}
            data-testid="call-title-input"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void saveTitle();
            }}
            aria-label="Call name"
            autoFocus
          />
        ) : (
          <h1 className={styles.title} data-testid="call-title">
            {call.title || "Call"}
          </h1>
        )}
        {!editingTitle ? (
          <button
            type="button"
            className={styles.changeName}
            data-testid="change-name"
            onClick={() => {
              setTitleDraft(call.title || "Call");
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
        {helperCanEmail && summaryEmailSent ? (
          <HelperEmailStatus testId="email-helper-status">
            {summaryEmailedLine(helperName, call.helperEmailedAt!)}
          </HelperEmailStatus>
        ) : null}
        {helperCanEmail && !summaryEmailSent ? (
          <button
            type="button"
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
          Everything that was said
        </button>
      </div>

      {tab === "full" ? (
        <p className={styles.fullText} data-testid="saved-full-text">
          {call.fullText}
        </p>
      ) : (
        <>
          <section className={styles.verdictCard} data-verdict={shown} data-testid="verdict-card">
            <VerdictIcon verdict={shown} />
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
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setCall((c) =>
                            c ? { ...c, todoStates: { ...c.todoStates, [item]: checked } } : c,
                          );
                          void setTodoChecked(call.id, item, checked);
                        }}
                      />
                      <span className={styles.todoText}>{item}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <div className={styles.footer} data-testid="call-actions">
        <button
          type="button"
          className={styles.deleteCall}
          data-testid="delete-call"
          onClick={() => setShowDeleteConfirm(true)}
        >
          Delete this call
        </button>
      </div>

      {showDeleteConfirm ? (
        <dialog className={styles.deleteDialog} open data-testid="delete-dialog">
          <p>Delete this call? You can&apos;t undo this.</p>
          <div className={styles.deleteDialogActions}>
            <button
              type="button"
              className={styles.deleteCall}
              data-testid="delete-confirm"
              onClick={() => void confirmDelete()}
            >
              Delete
            </button>
            <button
              type="button"
              className={styles.deleteKeep}
              data-testid="delete-keep"
              onClick={() => setShowDeleteConfirm(false)}
            >
              Keep it
            </button>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}