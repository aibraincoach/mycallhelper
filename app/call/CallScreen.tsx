"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { readSummaryAloud } from "@/lib/call/read-aloud";
import { formatCallFacts } from "@/lib/calls/format-facts";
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
import { SUMMARY_FAILED, VERDICT_COPY, WRITING_SUMMARY } from "@/lib/summary/display";

type Tab = "summary" | "full";

export function CallScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const writingParam = params.get("writing") === "1";

  const [call, setCall] = useState<CallRecord | null | undefined>(undefined);
  const [helper, setHelper] = useState<HelperRecord | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("summary");
  const [writing, setWriting] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [reading, setReading] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const summaryStarted = useRef(false);
  const stopReadingRef = useRef<(() => void) | null>(null);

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
    stopReadingRef.current = readSummaryAloud(call);
    setReading(true);
  };

  const confirmDelete = async () => {
    if (!id) return;
    await deleteCall(id);
    router.push("/");
  };

  if (call === undefined || helper === undefined) return null;
  if (!id || call === null) {
    return <p>Call not found.</p>;
  }

  if (writing || (writingParam && !call.title && !call.summaryFailed)) {
    return (
      <div className="call-writing" data-testid="call-writing">
        <p>{WRITING_SUMMARY}</p>
        <p className="spinner" aria-hidden data-testid="summary-spinner">
          …
        </p>
      </div>
    );
  }

  const showFailureBanner = call.summaryFailed || (!call.title && call.fullText.length > 0);
  const verdict = VERDICT_COPY[call.verdict];
  const showWarnings = call.verdict !== "ok" && call.reasons.length > 0;
  const todos = Object.keys(call.todoStates);
  const helperName = helper?.name ?? "Sarah";

  return (
    <div className="call-summary" data-testid="call-summary">
      {showFailureBanner ? (
        <p className="summary-failed" data-testid="summary-failed">
          {SUMMARY_FAILED}
        </p>
      ) : null}
      <header className="call-header">
        <div className="call-title-row">
          {editingTitle ? (
            <input
              className="call-title-input"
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
            <h1 data-testid="call-title">{call.title || "Call"}</h1>
          )}
          {!editingTitle ? (
            <button
              type="button"
              className="text-link"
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
        <p className="call-facts" data-testid="call-facts">
          {formatCallFacts(call.startTime, call.length)}
        </p>
        <div role="tablist" aria-label="Call details" className="call-tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "summary"}
            className={tab === "summary" ? "tab active" : "tab"}
            onClick={() => setTab("summary")}
          >
            Summary
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "full"}
            className={tab === "full" ? "tab active" : "tab"}
            onClick={() => setTab("full")}
          >
            Everything that was said
          </button>
        </div>
      </header>

      {tab === "full" ? (
        <p className="full-text" data-testid="saved-full-text">
          {call.fullText}
        </p>
      ) : (
        <>
          <section className="verdict-card" data-verdict={call.verdict} data-testid="verdict-card">
            <h2>{verdict.heading}</h2>
            <p>{verdict.body}</p>
            {call.verdict === "stop" && call.hungUp && verdict.hungUpExtra ? (
              <p data-testid="hung-up-well-done">{verdict.hungUpExtra}</p>
            ) : null}
          </section>
          {call.about.length ? (
            <section className="call-section">
              <h2>What the call was about</h2>
              <ul>
                {call.about.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {showWarnings ? (
            <section className="call-section">
              <h2>Warning signs I heard</h2>
              <ul>
                {call.reasons.map((r) => (
                  <li key={`${r.quote}-${r.why}`}>
                    <blockquote>{r.quote}</blockquote>
                    <p>{r.why}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {todos.length ? (
            <section className="call-section">
              <h2>What to do next</h2>
              <ul className="todo-list">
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
                      {item}
                    </label>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <div className="call-actions" data-testid="call-actions">
        <button type="button" className="button" data-testid="read-aloud" onClick={() => toggleReadAloud()}>
          {reading ? "Stop reading" : "Read aloud"}
        </button>
        {helper ? (
          <button
            type="button"
            className="button"
            data-testid="email-helper"
            disabled
            aria-describedby="email-helper-hint"
            title="Email isn't available yet"
          >
            {`Email to ${helperName}`}
          </button>
        ) : null}
        {helper ? (
          <p id="email-helper-hint" className="call-action-hint">
            Email to your helper is not set up yet.
          </p>
        ) : null}
        <button
          type="button"
          className="button button-danger"
          data-testid="delete-call"
          onClick={() => setShowDeleteConfirm(true)}
        >
          Delete this call
        </button>
      </div>

      {showDeleteConfirm ? (
        <dialog className="call-delete-dialog" open data-testid="delete-dialog">
          <p>Delete this call? You can&apos;t undo this.</p>
          <div className="call-delete-actions">
            <button type="button" className="button button-danger" data-testid="delete-confirm" onClick={() => void confirmDelete()}>
              Delete
            </button>
            <button type="button" className="button" data-testid="delete-keep" onClick={() => setShowDeleteConfirm(false)}>
              Keep it
            </button>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}