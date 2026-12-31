"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { claimEndingSummary, finishEndingSummary, getEndingSave, hasEndingSave, subscribeEndingSaves, waitForEndingSave } from "@/lib/listening/finish-call";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { readSummaryAloud } from "@/lib/call/read-aloud";
import { factSources, formatCheckedOn, sourceDomain } from "@/lib/facts/facts";
import { formatCallFacts } from "@/lib/calls/format-facts";
import { HelperEmailStatus } from "@/components/HelperEmailStatus";
import { Button } from "@/components/v5/Button";
import { Card } from "@/components/v5/Card";
import { MoreBelow } from "@/components/MoreBelow";
import { sampleReturnStore } from "@/lib/listening/sample-return";
import { SavedTabs } from "@/components/SavedTabs";
import { useCallActionGuard } from "../listening/useCallActionGuard";
import { unbrokenNumbers } from "@/components/UnbrokenNumbers";
import { CallNotFound } from "./CallNotFound";
import { canListen, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { markFirstVisitDone } from "@/lib/firstVisit";
import { usePrivacyLanguage } from "@/components/PrivacyEntry";
import { usePhoneBigText } from "@/lib/listening/use-phone-big-text";
import { EMAIL_PATTERN } from "@/lib/helper";
import {
  SUMMARY_SEND_FAILED,
  SUMMARY_SENDING,
  SUMMARY_SEND_LABEL,
  useHelperEmailLive,
} from "@/lib/helper-email/display";
import { sendHelperEmailForCallDetailed } from "@/lib/helper-email/send-from-call";
import { consentStateFor, noteConsentAnswer, refreshHelperStatus } from "@/lib/helper-email/consent-client";
import {
  applySummary,
  callSegments,
  deleteCall,
  getCall,
  getHelper,
  hasSummaryAttempt,
  markSummaryFailed,
  setCallOutcome,
  setCallTitle,
  setTodoChecked,
  type CallRecord,
  type HelperRecord,
} from "@/lib/db";
import { TranscriptRows } from "@/components/TranscriptRows";
import { requestSummary } from "@/lib/summary/client";
import {
  CANCEL_RENAME,
  NOTHING_HEARD,
  RENAME_FAILED,
  SAVE_CHANGES,
  SAVE_FAILED,
  SHOW_EVERYTHING_SAID,
  SUMMARY_FAILED,
  WRITING_SUMMARY,
  shownVerdict,
  todoItems,
  todoKey,
  todoChecked,
  partlyChecked,
  uncheckedCall,
  verdictCopy,
} from "@/lib/summary/display";
import { heardNothing, lostCallWords } from "@/lib/calls/heard-nothing";
import { isQuoteInText } from "@/lib/server/scam-check/rules";
import { useT } from "@/lib/i18n/react";
import styles from "./call-summary.module.css";

type Tab = "summary" | "full";

/** A delayed database read must not replace a newer consent answer for the same address. */
function withLatestConsent(current: HelperRecord | null | undefined, fresh: HelperRecord | null): HelperRecord | null {
  if (!current || !fresh || current.email.trim().toLowerCase() !== fresh.email.trim().toLowerCase()) return fresh;
  const email = current.email.trim().toLowerCase();
  if (current.helperConsentEmail?.trim().toLowerCase() !== email) return fresh;
  const previous = Date.parse(current.helperConsentCheckedAt ?? "");
  const incoming = fresh.helperConsentEmail?.trim().toLowerCase() === email
    ? Date.parse(fresh.helperConsentCheckedAt ?? "") : NaN;
  if (!Number.isFinite(previous) || (Number.isFinite(incoming) && incoming >= previous)) return fresh;
  return {
    ...fresh,
    helperConsentEmail: current.helperConsentEmail,
    helperConsentTicket: current.helperConsentTicket,
    helperConsentState: current.helperConsentState,
    helperConsentAskedAt: current.helperConsentAskedAt,
    helperConsentCheckedAt: current.helperConsentCheckedAt,
    helperConsentInviteSentAt: current.helperConsentInviteSentAt,
    helperConsentSwitchOn: current.helperConsentSwitchOn,
    helperConsentStatusUnknown: current.helperConsentStatusUnknown,
  };
}

function WordsButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className={styles.textLink} data-call-action="show-everything-said" data-testid="show-everything-said" onClick={onClick}>{label}</button>;
}

export function CallScreen() {
  const t = useT();
  const s = t.summary;
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const writingParam = params.get("writing") === "1";

  const [storedCall, setCall] = useState<CallRecord | null | undefined>(undefined);
  const endingSave = useSyncExternalStore(subscribeEndingSaves, () => getEndingSave(id), () => getEndingSave(null));
  const liveWordsFailed = endingSave.status === "words-failed";
  const wordsFailed = liveWordsFailed || (!!storedCall && lostCallWords(storedCall));
  const pendingWords = endingSave.status === "pending";
  const incompleteWords = pendingWords || wordsFailed;
  const call = useMemo(() => {
    if (!storedCall) return storedCall;
    if (endingSave.status === "saved") {
      if (endingSave.metadataFailed && endingSave.outcome) return { ...storedCall, ...endingSave.outcome, summaryFailed: true };
      // A completed in-document operation can still have a failed metadata
      // write. Its real transcript and check are available for the existing retry.
      return storedCall.endingPending && hasEndingSave(storedCall.id)
        ? { ...storedCall, endingPending: false as const } : storedCall;
    }
    const outcome = { ...storedCall, ...endingSave.outcome };
    return endingSave.status === "words-failed"
      ? { ...outcome, checked: false, checkedUpTo: 0, summaryFailed: true }
      : outcome;
  }, [storedCall, endingSave]);
  const [helper, setHelper] = useState<HelperRecord | null | undefined>(undefined);
  // Issue 536: the helper read has finished, whether it worked or not.
  const [helperReadId, setHelperReadId] = useState<string | null>(null);
  const helperReady = helperReadId === id;
  const emailLive = useHelperEmailLive();
  const [emailSending, setEmailSending] = useState(false);
  // Issue 204: set at the press itself, so a second press before the next render does nothing.
  const emailSendingRef = useRef(false);
  // Issue 204: the send failed and nothing could be stored (an IndexedDB write failed).
  const [emailError, setEmailError] = useState(false);
  // Issue 204: when the email went, if this device couldn't store it (the email still went).
  const [emailedAtUnstored, setEmailedAtUnstored] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("summary");
  const sawPendingTranscript = useRef<string | null>(null);
  const [wideLayout, setWideLayout] = useState(false);
  const transcriptHeadingRef = useRef<HTMLHeadingElement>(null);
  const transcriptRef = useRef<HTMLElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const readingView = useRef({ tab, wideLayout });
  readingView.current = { tab, wideLayout };
  const readingAnchor = useRef<{ row: HTMLElement; top: number } | null>(null);
  const [summaryCompletionNotice, setSummaryCompletionNotice] = useState("");
  const [wordsFailureNotice, setWordsFailureNotice] = useState("");
  const heldResult = useRef<{ id: string | null; held: boolean }>({ id, held: false });
  const inlineArrival = useRef<{ id: string | null; seen: boolean; sequence: number }>({ id, seen: false, sequence: 0 });
  const sampleDockRef = useRef<HTMLDivElement>(null);
  const summaryEndRef = useRef<HTMLSpanElement>(null);
  const [sampleDockHeight, setSampleDockHeight] = useState(0);
  const shortSaved = usePhoneBigText("(max-width: 1023.98px) and (max-height: 599.98px)");
  const [titleIsPhone, setTitleIsPhone] = useState(false);
  const { showing: privacyShowing } = usePrivacyLanguage();
  const practiceInline = wideLayout || shortSaved || (privacyShowing && titleIsPhone);

  const sampleReturn = useSyncExternalStore(sampleReturnStore.subscribe, sampleReturnStore.get, () => null);
  // Establish the viewport layout before the first saved-call frame. A
  // passive effect can briefly paint the wrong order on a slow reload.
  useLayoutEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const update = () => setWideLayout(wide.matches);
    update();
    wide.addEventListener("change", update);
    return () => wide.removeEventListener("change", update);
  }, []);
  const [writing, setWriting] = useState(false);
  const [finalSummaryReadId, setFinalSummaryReadId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [reading, setReading] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuNotices, setMenuNotices] = useState<Partial<Record<"read" | "email", boolean>>>({});
  const menuReadReasonId = useId();
  const menuEmailReasonId = useId();
  const closeMenu = () => {
    setMenuOpen(false);
    setMenuNotices({});
  };
  const summaryStarted = useRef<string | null>(null);
  const [slowSaveFailedId, setSlowSaveFailedId] = useState<string | null>(null);
  const [saveRetryId, setSaveRetryId] = useState<string | null>(null);
  const slowSaveFailed = !!id && (slowSaveFailedId === id || (endingSave.status === "saved" && endingSave.metadataFailed && saveRetryId !== id));
  const retrySlowSave = () => {
    summaryStarted.current = null;
    setSlowSaveFailedId(null);
    setSaveRetryId(id);
  };
  const stopReadingRef = useRef<(() => void) | null>(null);
  const fullTabRef = useRef<HTMLButtonElement>(null);
  // Slice 59 (issue 180, review F4): the name editor's save, its failure and the announcement.
  const [titleSaving, setTitleSaving] = useState(false);
  const [titleError, setTitleError] = useState<"empty" | "save" | false>(false);
  // The new title, read once by a polite live region after a save (no new words).
  const [titleAnnounce, setTitleAnnounce] = useState("");
  const titleErrorId = useId();
  const titleInputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  // Issue 180 (designer, PR 187): on a phone the name box is a textarea that grows to fit the
  // whole name, so its start is never hidden. iPad and wider keep the one-line input.
  useLayoutEffect(() => {
    const narrow = window.matchMedia("(max-width: 599.98px)");
    const sync = () => setTitleIsPhone(narrow.matches);
    sync();
    narrow.addEventListener("change", sync);
    return () => narrow.removeEventListener("change", sync);
  }, []);
  // The phone box's height follows its text: no scroll bar inside it.
  useLayoutEffect(() => {
    const box = titleInputRef.current;
    if (!editingTitle || !titleIsPhone || !box || box.tagName !== "TEXTAREA") return;
    const fit = () => {
      box.style.height = "auto";
      box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [editingTitle, titleIsPhone, titleDraft]);
  const moreRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const firstMenuItemRef = useRef<HTMLButtonElement>(null);
  // Slice 52 F13: the title takes focus when the summary replaces "Writing your summary…".
  const titleRef = useRef<HTMLHeadingElement>(null);
  const verdictHeadingRef = useRef<HTMLHeadingElement>(null);
  // Slice 52 F5: focus goes to the sent line, or back to the Email button after a failure.
  const emailButtonRef = useRef<HTMLButtonElement>(null);
  const emailSentRef = useRef<HTMLSpanElement>(null);
  // Issue 204: when the summary fails, focus goes to the failure card (its button comes next).
  const failedCardRef = useRef<HTMLDivElement>(null);
  const uncheckedCardRef = useRef<HTMLDivElement>(null);
  // Slice 52 F12: a to-do tick that could not be saved (it is reverted and this says so).
  const [todoError, setTodoError] = useState(false);
  // Slice 58 (issue 179, slice 52 F6): deleting (the Delete button is busy until it is done),
  // and slice 52 F12: a delete that failed (the dialog stays open and says so).
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(false);
  const deleteTextId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const deleteScrollRef = useRef<HTMLDivElement>(null);
  const deleteEndRef = useRef<HTMLSpanElement>(null);
  // Slice 25 (issue 104) and slice 52 F6: the delete confirm takes focus on "Keep it"; Escape or
  // "Keep it" closes it and focus goes back to the More button that opened the menu (issue 282).
  const keepRef = useRef<HTMLButtonElement>(null);
  const deleteConfirmRef = useRef<HTMLButtonElement>(null);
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
  // Issue 282: the "⋯" menu takes focus on its first item; Escape or a press outside closes it.
  useEffect(() => {
    if (!menuOpen) return;
    firstMenuItemRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const fromInside = menuRef.current?.contains(document.activeElement) ?? false;
      closeMenu();
      if (fromInside) moreRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) closeMenu();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
    };
  }, [menuOpen]);
  const closeDeleteConfirm = () => {
    if (deleting) return;
    dialogRef.current?.close();
    setShowDeleteConfirm(false);
    setDeleteError(false);
    focusNext.current = moreRef;
  };
  // F13: when the summary replaces "Writing your summary…", focus goes to its title.
  const shownWritingRef = useRef(false);

  const readGeneration = useRef(0);
  const currentId = useRef(id);
  currentId.current = id;
  const refresh = useCallback(async (callId: string) => {
    const generation = ++readGeneration.current;
    // Only a read begun after the summary commit can serve the final view.
    const final = getEndingSave(callId).summary === "done";
    const accept = () => currentId.current === callId && generation === readGeneration.current;
    try {
      const record = await getCall(callId);
      if (accept()) {
        if (readingView.current.tab === "full" || readingView.current.wideLayout) {
          const rows = transcriptRef.current?.querySelectorAll<HTMLElement>(".transcript-row") ?? [];
          const visible = [...rows].find(row => {
            const rect = row.getBoundingClientRect();
            return rect.bottom > 72 && rect.top < window.innerHeight;
          });
          if (visible) readingAnchor.current = { row: visible, top: visible.getBoundingClientRect().top };
        }
        setCall(record ?? null);
        if (final) {
          setFinalSummaryReadId(callId);
          setSlowSaveFailedId(current => current === callId ? null : current);
        }
      }
      return record;
    } catch (error) {
      if (accept() && final) {
        // A failed final read must never expose the record from before the warning.
        setCall(null);
        setFinalSummaryReadId(callId);
        setSlowSaveFailedId(current => current === callId ? null : current);
      }
      throw error;
    }
  }, []);
  useLayoutEffect(() => {
    const anchor = readingAnchor.current;
    readingAnchor.current = null;
    const page = summaryRef.current;
    if (!page || !anchor?.row.isConnected || (tab !== "full" && !wideLayout)) return;
    const restore = () => {
      if (!anchor.row.isConnected) return;
      const delta = anchor.row.getBoundingClientRect().top - anchor.top;
      if (Math.abs(delta) <= 0.5) return;
      const top = window.scrollY + delta;
      // A new warning can replace the scroll cue's reserved space. If the
      // reader was near the end, retain just enough room to keep their line.
      const available = document.documentElement.scrollHeight - window.innerHeight;
      if (top > available) {
        const reserve = parseFloat(page.style.getPropertyValue("--v5-reading-reserve")) || 0;
        page.style.setProperty("--v5-reading-reserve", `${reserve + Math.ceil(top - available)}px`);
      }
      window.scrollTo({ top, behavior: "instant" });
    };
    restore();
    // The cue recalculates after the first layout, so restore once more
    // before the next paint if its padding has changed.
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  }, [storedCall, finalSummaryReadId, tab, wideLayout]);
  useLayoutEffect(() => {
    if (tab !== "full" && !wideLayout) summaryRef.current?.style.removeProperty("--v5-reading-reserve");
  }, [id, tab, wideLayout]);


  useEffect(() => {
    setHelper(undefined);
    setHelperReadId(null);
    setFinalSummaryReadId(null);
    if (!id) {
      setCall(null);
      return;
    }
    let active = true;
    void refresh(id).catch(() => { if (active && currentId.current === id) setCall(null); });
    void getHelper()
      .then((h) => {
        if (!active) return;
        setHelper(h ?? null);
        // A status request started on My calls may finish while this page is
        // open. The shared lock reuses that work; the first display never waits.
        if (h) {
          void refreshHelperStatus()
            .then(() => getHelper())
            .then((fresh) => { if (active) setHelper((current) => withLatestConsent(current, fresh ?? null)); })
            .catch(() => {});
        }
      })
      .catch(() => {
        // A failed read still lets the saved call open. Leave helper unset so
        // the sample "Add someone to call" line stays hidden.
      })
      .finally(() => {
        if (active) setHelperReadId(id);
      });
    return () => {
      active = false;
    };
  }, [id, refresh]);

  useEffect(() => {
    return () => {
      stopReadingRef.current?.();
    };
  }, []);

  // A normal saved-call route waits in the pending view, then claims its
  // one owed summary. An explicit writing route keeps its existing deadline.
  const normalSaveSettled = !writingParam && saveRetryId !== id && !pendingWords;
  const previousEnding = useRef({ id, result: endingSave });
  useEffect(() => {
    const previous = previousEnding.current;
    previousEnding.current = { id, result: endingSave };
    if (!id || previous.id !== id || previous.result === endingSave ||
        endingSave.status === "pending" || endingSave.summary === "writing") return;
    void refresh(id).catch(() => {});
  }, [id, endingSave, refresh]);

  useEffect(() => {
    if (!id || summaryStarted.current === id) return;
    const current = getEndingSave(id);
    const initiallyTracked = hasEndingSave(id);
    const explicit = writingParam || saveRetryId === id;
    if (!explicit && (!normalSaveSettled || current.summary !== "owed")) return;
    if (current.summary === "writing" || current.summary === "done") {
      if (writingParam) router.replace(`/call?id=${encodeURIComponent(id)}`, { scroll: false });
      return;
    }
    summaryStarted.current = id;
    setWriting(true);
    let cancelled = false;
    let finished = false;
    const finish = () => {
      if (cancelled) return;
      finished = true;
      setWriting(false);
      setSaveRetryId(null);
      if (writingParam) router.replace(`/call?id=${encodeURIComponent(id)}`, { scroll: false });
    };
    void (async () => {
      const saved = await waitForEndingSave(id);
      if (cancelled) return;
      if (saved.status === "saved" && saved.metadataFailed && saveRetryId !== id) {
        setSlowSaveFailedId(id);
        finish();
        return;
      }
      if (saved.status !== "saved") {
        if (saved.status === "pending") setSlowSaveFailedId(id);
        finish();
        return;
      }
      let record = await getCall(id).catch(() => undefined);
      if (cancelled) return;
      if (!record) {
        // The final-record observer owns state when another view has begun
        // or finished the tracked summary.
        if (getEndingSave(id).summary === "owed" || !hasEndingSave(id)) setCall(null);
        finish();
        return;
      }
      if (saved.metadataFailed && saved.outcome) {
        record = { ...record, ...saved.outcome };
        // Retry must persist the actual warning before a summary can use it.
        try { await setCallOutcome(id, saved.outcome); } catch { finish(); return; }
      }
      if ((record.endingPending && !hasEndingSave(id)) || lostCallWords(record)) {
        setCall(record);
        finish();
        return;
      }
      // Do not revive a deleted call or issue a duplicate request on another
      // opening while the first request is still running.
      // The wait and fresh read can both outlive another view's claim.
      // A tracked real call must still own "owed" at the actual send.
      const trackedSummary = hasEndingSave(id);
      if ((!trackedSummary && initiallyTracked && !record.demo) ||
          (!trackedSummary && hasSummaryAttempt(record)) ||
          !claimEndingSummary(id, explicit)) {
        finish();
        return;
      }
      setCall(record);
      try {
        if (!record.fullText.trim()) {
          await markSummaryFailed(id);
        } else {
          const inCallVerdict = record.verdict;
          const result = await requestSummary(record.fullText, record.lang ?? "en", record.id);
          if (result.ok) {
            await applySummary(id, {
              title: result.title,
              about: result.about,
              verdict: result.verdict,
              reasons: result.reasons,
              todo: result.todo,
            }, inCallVerdict);
          } else {
            await markSummaryFailed(id);
          }
        }
      } catch {
        await markSummaryFailed(id).catch(() => {});
      } finally {
        finishEndingSummary(id);
      }
      if (!cancelled) await refresh(id).catch(() => {});
      finish();
    })();
    return () => {
      cancelled = true;
      if (!finished && summaryStarted.current === id) summaryStarted.current = null;
    };
  }, [id, refresh, router, writingParam, saveRetryId, normalSaveSettled]);

  // Issue 180: leave the name editor; focus goes back to the More button (issue 282).
  const endTitleEdit = () => {
    setEditingTitle(false);
    setTitleError(false);
    focusNext.current = moreRef;
  };

  // Issue 282: Rename opens the name editor from the More menu.
  const startRename = () => {
    closeMenu();
    setTitleDraft(call?.title || t.myCalls.untitled);
    setTitleError(false);
    setTitleAnnounce("");
    setEditingTitle(true);
  };

  // Cancel or Escape: the old name stays. Ignored while a save is running.
  const cancelTitleEdit = () => {
    if (titleSaving) return;
    endTitleEdit();
  };

  const saveTitle = async () => {
    if (titleSaving) return;
    if (!id) return;
    if (!titleDraft.trim()) {
      setTitleError("empty");
      titleInputRef.current?.focus();
      return;
    }
    const newTitle = titleDraft.trim();
    setTitleSaving(true);
    setTitleError(false);
    try {
      await setCallTitle(id, titleDraft);
    } catch {
      // The box stays open with the typed name, and the error line says so.
      setTitleSaving(false);
      setTitleError("save");
      focusNext.current = titleInputRef;
      return;
    }
    setTitleSaving(false);
    setCall((c) => (c ? { ...c, title: newTitle } : c));
    // Supersede any read that began before this committed rename, including
    // a final-summary reread in a second view.
    void refresh(id).catch(() => {});
    setTitleAnnounce(newTitle);
    endTitleEdit();
  };

  const toggleReadAloud = () => {
    if (reading) {
      stopReadingRef.current?.();
      stopReadingRef.current = null;
      setReading(false);
      return;
    }
    if (!call || incompleteWords || summaryBusy) return;
    // #76: back to "Read aloud" when speech ends, fails or is cancelled. Only
    // the current reading may reset it (a cancelled earlier one fires late).
    const stop = readSummaryAloud(
      call,
      () => {
        if (stopReadingRef.current !== stop) return;
        stopReadingRef.current = null;
        setReading(false);
      },
      window.speechSynthesis,
      t,
    );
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
      // The call is still there, so the dialog stays open and Delete can be pressed again; F12
      // says so. Focus goes back to Delete, which was disabled while busy, or to "Delete this
      // call" if the dialog has closed meanwhile (PR 181).
      setDeleting(false);
      setDeleteError(true);
      focusNext.current = dialogRef.current?.open ? deleteConfirmRef : moreRef;
      return;
    }
    // F6: replace, so Back never lands on the deleted call.
    router.replace("/my-calls");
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

  // Issue 204: the button stays busy until the stored result is on screen ("Emailed to …" or
  // "Couldn't send. Try again"); success is never shown before the send and its record succeed.
  const sendSummaryEmail = async () => {
    if (!id || !call || !helper || incompleteWords || summaryBusy || emailSendingRef.current || call.helperEmailedAt || emailedAtUnstored) return;
    if (!helper.email?.trim() || !EMAIL_PATTERN.test(helper.email.trim())) return;
    emailSendingRef.current = true;
    setEmailSending(true);
    setEmailError(false);
    let sent = false;
    try {
      const { result, sentAt, stored, error, consent } = await sendHelperEmailForCallDetailed(call, helper, "summary");
      if (result === "sent" && sentAt && !stored) {
        // The email went but this device couldn't record it: say it was sent, never "Couldn't send".
        setEmailedAtUnstored(sentAt);
        sent = true;
      } else {
        const record = await refresh(id);
        sent = !!record?.helperEmailedAt;
        // Round 2.6: no and waiting show their own sentence and update the
        // stored state; unknown shows "Couldn't send. Try again." with the button.
        if (!sent && error === "not_confirmed" && consent === "unknown") setEmailError(true);
        else if (!sent && error === "not_confirmed" && (consent === "no" || consent === "waiting")) {
          const email = helper.email.trim();
          const checkedAt = new Date().toISOString();
          setHelper((current) => current?.email.trim().toLowerCase() === email.toLowerCase()
            ? withLatestConsent(current, { ...current, helperConsentEmail: email, helperConsentState: consent, helperConsentSwitchOn: true, helperConsentStatusUnknown: false, helperConsentCheckedAt: checkedAt })
            : current);
          void noteConsentAnswer(email, consent, checkedAt);
        } else if (!sent && result !== "skipped") setEmailError(true);
      }
    } catch {
      // A failed IndexedDB read or write: the button comes back with the failure words.
      setEmailError(true);
    } finally {
      emailSendingRef.current = false;
      setEmailSending(false);
      // Issue 282: on success the menu closes and the muted emailed line takes focus; on a
      // failure the menu stays open with the button's failure words.
      if (sent) closeMenu();
      focusNext.current = sent ? emailSentRef : emailButtonRef;
    }
  };

  const startRealCall = async () => {
    markFirstVisitDone();
    if (!canListen()) {
      router.push("/problem?kind=e");
      return;
    }
    const permission = await microphonePermission();
    if (permission === "granted") {
      markStartIntent();
      router.push("/listening");
      return;
    }
    router.push("/allow-microphone");
  };

  const awaitingTrackedSummary = endingSave.summary === "writing" ||
    (endingSave.summary === "done" && finalSummaryReadId !== id);
  if (pendingWords && (tab === "full" || wideLayout)) sawPendingTranscript.current = id;
  else if (tab !== "full" && !wideLayout) sawPendingTranscript.current = null;
  const transcriptLine = pendingWords ? s.transcriptSaving : wordsFailed ? s.transcriptMissing : null;
  const reserveTranscriptLine = !!transcriptLine || (!!id && sawPendingTranscript.current === id);
  const summaryBusy = !!id && (awaitingTrackedSummary || (!slowSaveFailed && !wordsFailed &&
    ((writing && (!call || !hasSummaryAttempt(call))) ||
      (normalSaveSettled && endingSave.summary === "owed" && summaryStarted.current !== id) ||
      (!!call && helperReady && writingParam && !hasSummaryAttempt(call)))));
  // All summary entry routes use the saved-call layout, including countdown,
  // Open now, See the summary, and a slow-save retry.
  const inlineWriting = summaryBusy;
  const currentVerdict = call ? shownVerdict(call) : endingSave.status !== "saved" ? shownVerdict(endingSave.outcome) : "ok";
  if (heldResult.current.id !== id) heldResult.current = { id, held: false };
  if (call && !call.demo && currentVerdict === "ok" && (pendingWords || summaryBusy)) {
    heldResult.current.held = true;
  }
  if (inlineArrival.current.id !== id) inlineArrival.current = { id, seen: false, sequence: 0 };
  if (inlineWriting && call) inlineArrival.current.seen = true;
  if (inlineArrival.current.seen && !summaryBusy) {
    inlineArrival.current.seen = false;
    // A save timeout has not produced a summary. Its Try again action is
    // available immediately; only an actual final record can move the title.
    if (finalSummaryReadId === id) inlineArrival.current.sequence++;
  }
  const warningGuard = useCallActionGuard(summaryRef, heldResult.current.held && currentVerdict !== "ok",
    inlineArrival.current.sequence ? `${id}:${inlineArrival.current.sequence}` : null);
  useEffect(() => {
    setWordsFailureNotice(wordsFailed ? s.wordsSaveFailed : "");
  }, [id, wordsFailed, s.wordsSaveFailed]);
  const wordsFailureAnnouncement = <span className="visually-hidden" role="status" aria-atomic="true" data-testid="words-failure-announcement">{wordsFailureNotice}</span>;
  useEffect(() => {
    if (summaryBusy) {
      shownWritingRef.current = true;
      setSummaryCompletionNotice("");
      return;
    }
    if (shownWritingRef.current && call) {
      shownWritingRef.current = false;
      const readingWords = tab === "full" || !!transcriptRef.current?.contains(document.activeElement);
      if (readingWords || editingTitle || menuOpen) {
        if (shownVerdict(call) !== "ok") setSummaryCompletionNotice(verdictCopy(call, t).heading);
        return;
      }
      const warning = shownVerdict(call) !== "ok" ? verdictHeadingRef.current : null;
      (warning ?? failedCardRef.current ?? uncheckedCardRef.current ?? titleRef.current)?.focus({ preventScroll: true });
    }
  }, [summaryBusy, call, tab, wideLayout, t, editingTitle, menuOpen]);

  useLayoutEffect(() => {
    const dock = sampleDockRef.current;
    if (!dock) { setSampleDockHeight(0); return; }
    const root = document.documentElement;
    const update = () => {
      const pinned = getComputedStyle(dock).position === "fixed";
      const height = pinned ? dock.getBoundingClientRect().height : 0;
      setSampleDockHeight(height);
      root.style.setProperty("--v5-sample-dock", `${height}px`);
      root.style.scrollPaddingBottom = `${height}px`;
    };
    const observer = new ResizeObserver(update);
    observer.observe(dock);
    update();
    return () => {
      observer.disconnect();
      root.style.removeProperty("--v5-sample-dock");
      root.style.removeProperty("scroll-padding-bottom");
    };
  }, [call?.demo, helperReady, wideLayout, shortSaved, privacyShowing]);

  // No id, or an id this device doesn't have: say so at once (the helper record isn't needed).
  if (!id) return <CallNotFound />;

  const checkingCard = <Card tone="plain" data-testid="verdict-card" data-verdict="pending">
    <h2>{s.checkingSavedTitle}</h2><p className={styles.heldCheckingLine}>{s.checkingSavedBody}</p>
  </Card>;
  const holdCard = (card: React.ReactNode) => heldResult.current.held ? (
    <div className={styles.heldVerdict} data-testid="held-result">
      <Card tone="plain" className={styles.heldVerdictMeasure} aria-hidden="true" inert>
        <h2>{s.unchecked.heading}</h2><p>{s.unchecked.line}</p>
        <span className={styles.heldMeasureLink}>{s.showEverythingSaid}</span>
      </Card>
      <Card tone="plain" className={styles.heldVerdictMeasure} aria-hidden="true" inert>
        <h2>{s.uncheckedPartly.heading}</h2><p>{s.uncheckedPartly.line}</p>
        <span className={styles.heldMeasureLink}>{s.showEverythingSaid}</span>
      </Card>
      {card}
    </div>
  ) : card;
  const wordsFailureResult = (checked: boolean) => <Card tone="plain" data-verdict="unchecked" data-testid="verdict-card">
    <h2>{checked ? s.uncheckedPartly.heading : s.unchecked.heading}</h2>
    <p>{checked ? s.uncheckedPartly.line : s.unchecked.line}</p>
  </Card>;

  const normalPending = pendingWords && !writingParam && !slowSaveFailed && saveRetryId !== id;
  if (normalPending && call === null) {
    const shown = shownVerdict(endingSave.outcome);
    const warning = verdictCopy(endingSave.outcome, t, false);
    return <div className={styles.summary} data-v5-screen="" data-testid="call-summary">
      <Link className={styles.backLink} href="/my-calls" data-call-action="top-bar-back" data-testid="top-bar-back">‹ {t.topBar.myCalls}</Link>
      {shown !== "ok" ? <Card tone={shown} data-testid="verdict-card" data-verdict={shown}><h2>{warning.heading}</h2><p>{warning.body}</p></Card> : holdCard(checkingCard)}
      <h1 className={styles.title}>{storedCall?.title || t.myCalls.untitled}</h1>
      <Card tone="plain" data-testid="summary-pending-save">
        <p role="status">{s.slowSavePending}</p>
      </Card>
    </div>;
  }

  const writingView = <div className={styles.writing} data-testid="call-writing" role="status"><p>{s.writing}</p></div>;


  const slowSaveMessage = <div data-testid="summary-failed">
    <p>{s.slowSaveIntro}</p>
    <div className={styles.saveStatus} data-placeholder={s.slowSavePending}>
      <p aria-live="polite" aria-atomic="true" data-testid="summary-save-status">{endingSave.status === "saved" ? s.slowSaveSaved : s.slowSavePending}</p>
    </div>
  </div>;
  if (liveWordsFailed && !call) {
    const shown = shownVerdict(endingSave.outcome);
    const warning = verdictCopy(endingSave.outcome, t, false);
    return <div className={styles.summary} data-v5-screen="" data-testid="call-summary">
      {shown !== "ok" ? <Card tone={shown} data-testid="verdict-card" data-verdict={shown}><h2>{warning.heading}</h2><p>{warning.body}</p></Card> : holdCard(wordsFailureResult(endingSave.outcome.checked === true))}
      {wordsFailureAnnouncement}
      <Card tone="plain" data-testid="summary-failed-card" className={styles.failedCard}>
        <p data-testid="summary-failed">{s.wordsSaveFailed}</p>
        <Button kind="plain" onClick={() => { if (id) void refresh(id).catch(() => {}).finally(() => setTab("full")); }}>{s.showSavedWords}</Button>
        {tab === "full" && <p>{t.callNotFound.text}</p>}
      </Card>
    </div>;
  }
  if (slowSaveFailed && !call) {
    return <Card tone="plain" data-v5-screen="" data-testid="summary-failed-card" className={styles.failedCard}>
      {slowSaveMessage}
      <Button kind="plain" data-call-action="summary-save-retry" data-testid="summary-save-retry" onClick={retrySlowSave}>{t.problems.tryAgain}</Button>
    </Card>;
  }
  if (call === null) return <CallNotFound />;
  if (call === undefined || (!helperReady && !slowSaveFailed && !normalPending && !wordsFailed)) return null;

  const showFailureBanner = !summaryBusy && !incompleteWords && (slowSaveFailed || call.summaryFailed || (!call.title && call.fullText.length > 0));
  const nothingHeard = !call.fullText.trim();
  // #85: one shown verdict for the card, the list, read-aloud and the email.
  const shown = shownVerdict(call);
  // Issue 420: the app heard no words, so the call never looks safe — but only
  // when the stored verdict is "ok"; a saved warning always shows.
  const silent = !summaryBusy && !incompleteWords && shown === "ok" && heardNothing(call);
  // Issue 378: words heard, but neither a check nor the summary answered: the white
  // "I couldn't check this call" card, never the green "No warning signs".
  // While writing, the held checking card shows instead.
  const unchecked = (wordsFailed && shown === "ok") || uncheckedCall(call, summaryBusy);
  // A check answered, then later words were not checked, and the summary failed.
  const partly = partlyChecked(call, summaryBusy);
  const openEverythingSaid = () => {
    if (slowSaveFailed && id && endingSave.status === "saved") void refresh(id).catch(() => {});
    if (wideLayout) {
      transcriptHeadingRef.current?.focus();
      return;
    }
    setTab("full");
    window.scrollTo(0, 0);
    // The button goes away with the tab change: put keyboard focus on the tab it opened.
    fullTabRef.current?.focus({ preventScroll: true });
  };
  const showWarnings = shown !== "ok" && call.reasons.length > 0;
  const verdict = verdictCopy(call, t, showWarnings && !summaryBusy && !silent && (wideLayout || tab === "summary"));
  const todos = todoItems(call, t);
  const helperName = helper?.name?.trim() || s.yourHelper;
  const helperCanEmail = !!helper?.email?.trim() && EMAIL_PATTERN.test(helper.email.trim());
  // Issue 328 PR (2) round 2: no summary button while the helper hasn't
  // answered or said no; the round 2 (b) sentence for that state stands in
  // its place. The stored state counts only for the current address and never
  // while the switch is off (round 2.3, 2.7).
  const storedConsent = consentStateFor(helper);
  const refusal = storedConsent === "waiting" || storedConsent === "no" ? storedConsent : null;
  const blockedSentence =
    refusal === "waiting" ? t.myCalls.waitingConsent(helperName) : t.myCalls.saidNo(helperName);
  const summaryEmailedAt = call.helperEmailedAt ?? emailedAtUnstored ?? undefined;
  const summaryEmailSent = !!summaryEmailedAt;
  const showSummaryEmailRetry = helperCanEmail && !summaryEmailSent && call.helperEmailFailed;

  const backLink = <Link className={styles.backLink} href={call.demo && sampleReturn?.ended ? sampleReturn.href : "/my-calls"} data-call-action="top-bar-back" data-testid="top-bar-back">‹ {call.demo && sampleReturn?.ended && sampleReturn.href !== "/my-calls" ? t.help.backLabel : t.topBar.myCalls}</Link>;
  const ordinaryFailure = showFailureBanner && !slowSaveFailed && !silent && !unchecked && !partly ? (
        <Card tone="plain" className={styles.failedCard} data-testid="summary-failed-card" ref={failedCardRef} tabIndex={-1}>
          <p className={styles.failedText} data-testid="summary-failed">{nothingHeard ? s.nothingHeard : s.failed}</p>
          {!nothingHeard && tab === "summary" && <WordsButton label={s.showEverythingSaid} onClick={openEverythingSaid} />}
        </Card>
      ) : null;
  const readBlocked = wordsFailed ? s.menuLostReadReason : pendingWords ? s.menuSavingReason : summaryBusy ? s.menuWritingReason : null;
  const emailBlocked = wordsFailed ? s.menuLostEmailReason : pendingWords ? s.menuSavingReason : summaryBusy ? s.menuWritingReason : null;
  const emailItemVisible = !call.demo && helperCanEmail && !summaryEmailSent && emailLive && !refusal &&
    (!!emailBlocked || (!silent && !unchecked && !partly));
  const readNotice = menuNotices.read && readBlocked;
  const emailNotice = menuNotices.email && emailBlocked;
  const menuNotice = (item: "read" | "email") =>
    setMenuNotices(notices => ({ ...notices, [item]: true }));
  const moreMenu = !editingTitle ? (
            <div className={styles.moreWrap} ref={menuRef}>
              <button
                type="button"
                ref={moreRef}
                className={styles.moreButton}
                data-call-action="call-more" data-testid="call-more"
                aria-label={s.more}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => { if (menuOpen) closeMenu(); else setMenuOpen(true); }}
              >
                <span className={styles.moreFace} aria-hidden="true">
                  {s.more} ▾
                </span>
              </button>
              {menuOpen ? (
                <div className={styles.menu} role="menu" aria-label={s.more} data-testid="call-menu">
                  <button
                    type="button"
                    role="menuitem"
                    ref={firstMenuItemRef}
                    className={styles.menuItem}
                    data-call-action="menu-read-aloud" data-testid="menu-read-aloud"
                    aria-disabled={!!readBlocked || undefined}
                    aria-describedby={readNotice ? menuReadReasonId : undefined}
                    onClick={() => {
                      if (readBlocked) { menuNotice("read"); return; }
                      toggleReadAloud();
                      closeMenu();
                      moreRef.current?.focus();
                    }}
                  >
                    {reading ? s.stopReading : s.readAloud}
                  </button>
                  <p id={menuReadReasonId} role="status" aria-atomic="true" className={readNotice ? styles.menuReason : "visually-hidden"}>{readNotice}</p>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    data-call-action="change-name" data-testid="change-name"
                    onClick={startRename}
                  >
                    {s.changeName}
                  </button>
                  {/* Issue 402: practice calls never send an email. Issue 420: no email for a call with no heard words.
                      Issue 378: none for an unchecked call either (the email would say no warning signs). */}
                  {/* Issue 328 PR (2): no button to email the summary while waiting or after a
                      no; the round 2 (b) sentence for that state stands there instead. */}
                  {emailItemVisible ? <>
                    <button
                      type="button"
                      role="menuitem"
                      ref={emailButtonRef}
                      className={styles.menuItem}
                      data-call-action="email-helper" data-testid="email-helper"
                      disabled={emailSending}
                      aria-disabled={!!emailBlocked || undefined}
                      aria-describedby={emailNotice ? menuEmailReasonId : undefined}
                      aria-busy={emailSending || undefined}
                      onClick={() => {
                        if (emailBlocked) { menuNotice("email"); return; }
                        void sendSummaryEmail();
                      }}
                    >
                      {emailSending
                        ? t.helperEmail.sending
                        : showSummaryEmailRetry || emailError
                          ? t.helperEmail.sendFailed
                          : t.helperEmail.sendLabel(helperName)}
                    </button>
                    <p id={menuEmailReasonId} role="status" aria-atomic="true" className={emailNotice ? styles.menuReason : "visually-hidden"}>{emailNotice}</p>
                  </> : null}
                  <div className={styles.menuRule} role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className={`${styles.menuItem} ${styles.menuDanger}`}
                    data-call-action="delete-call" data-testid="delete-call"
                    onClick={() => {
                      closeMenu();
                      setShowDeleteConfirm(true);
                    }}
                  >
                    {s.deleteCall}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null;
  const resultCard = shown === "ok" && !call.demo && wordsFailed
    ? wordsFailureResult(endingSave.status === "words-failed" && endingSave.outcome.checked === true)
    : shown === "ok" && !call.demo && (pendingWords || summaryBusy) ? checkingCard : call.demo ? (
        <div data-testid="practice-bar"><Card tone="plain" data-testid="verdict-card" data-verdict={shown}>
          <h2>{s.v5.practiceTitle}</h2>
          <p>{shown === "ok" ? t.sampleEnd.realLine : <>{s.v5.practiceBefore}<strong className={shown === "stop" ? styles.stopWord : styles.carefulWord}>{shown === "stop" ? t.listening.v4.stop.word : t.listening.advice.careful.title}</strong>{s.v5.practiceAfter}</>}</p>
          </Card>
          {helper === null && <div className={styles.sampleAdd}><p data-testid="sample-add-person-line">{t.sampleEnd.addPersonLine}</p><Link href="/?mode=edit" data-call-action="sample-add-person" data-testid="sample-add-person">{t.sampleEnd.addPersonLink}</Link></div>}
        </div>
      ) : silent ? (
        <Card tone="plain" data-verdict="none" data-testid="verdict-card">
          <h2>{s.noWords.heading}</h2>
          <p>{s.noWords.line}</p>
          <p data-testid="silent-tip">{s.noWords.tip}</p>
        </Card>
      ) : !incompleteWords && (unchecked || partly) ? (
        <Card tone="plain" data-verdict="unchecked" data-testid="verdict-card" ref={uncheckedCardRef} tabIndex={-1}>
          <h2>{partly ? s.uncheckedPartly.heading : s.unchecked.heading}</h2>
          <p>{partly ? s.uncheckedPartly.line : s.unchecked.line}</p>
          {!slowSaveFailed && (wideLayout || tab === "summary") && <WordsButton label={s.showEverythingSaid} onClick={openEverythingSaid} />}
        </Card>
      ) : (
        <Card tone={shown === "ok" ? "plain" : shown} data-verdict={shown} data-testid="verdict-card">
          <h2 ref={verdictHeadingRef} tabIndex={-1}>{verdict.heading}</h2>
          <p>{shown === "stop" && call.hungUp && verdict.hungUpExtra ? `${verdict.body} ${verdict.hungUpExtra}` : verdict.body}</p>
        </Card>
      );
  const verdictCard = holdCard(resultCard);
  const practiceStart = call.demo && <div className={styles.practiceStart} ref={sampleDockRef}
    data-v5-page-dock="" data-in-flow={practiceInline ? "true" : undefined}>
    <Button kind="main" data-call-action="start-real-call" onClick={() => void startRealCall()}>{s.v5.startReal}</Button>
  </div>;
  const secondaryFailure = <>
      {normalPending && <Card tone="plain" className={styles.failedCard} data-testid="summary-pending-save">
        <p role="status">{s.slowSavePending}</p>
      </Card>}
      {slowSaveFailed && !wordsFailed && <Card tone="plain" className={styles.failedCard} data-testid="summary-failed-card" ref={failedCardRef} tabIndex={-1}>
        {slowSaveMessage}
        {tab === "summary" && <Button kind="plain" data-call-action="show-everything-said" data-testid="show-everything-said" onClick={openEverythingSaid}>{s.showEverythingSaid}</Button>}
        <Button kind="plain" data-call-action="summary-save-retry" data-testid="summary-save-retry" onClick={retrySlowSave}>{t.problems.tryAgain}</Button>
      </Card>}
      {wordsFailed && <Card tone="plain" data-testid="summary-failed-card" className={styles.failedCard}>
        <p data-testid="summary-failed">{s.wordsSaveFailed}</p>
        <Button kind="plain" data-call-action="show-saved-words" onClick={openEverythingSaid}>{s.showSavedWords}</Button>
      </Card>}
  </>;

  return (
    <div
      className={styles.summary}
      ref={summaryRef}
      {...warningGuard}
      data-v5-screen=""
      data-testid="call-summary"
      data-demo={call.demo ? "true" : undefined}
    >
      <div className={styles.navigationRow} data-testid="saved-call-navigation">{backLink}{moreMenu}</div>
      {verdictCard && <div className={styles.topCards} data-testid="phone-top-cards">{verdictCard}</div>}
      {practiceInline && practiceStart}

      <div className={styles.titleRow}>
        {editingTitle ? (
          // Issue 180: Save changes and Cancel under the box. Tapping away does nothing; the
          // box stays open until one of them (or Enter / Escape) is used.
          <div className={styles.titleEdit} data-testid="call-title-edit">
            {(() => {
              const boxProps = {
                ref: titleInputRef,
                "data-testid": "call-title-input",
                value: titleDraft,
                onChange: (e: { target: { value: string } }) => {
                  // A name is one line: a typed or pasted line break becomes a space.
                  setTitleDraft(e.target.value.replace(/[\r\n]+/g, " "));
                  setTitleError(false);
                },
                onKeyDown: (e: { key: string; preventDefault: () => void; nativeEvent: { isComposing?: boolean } }) => {
                  // An IME still composing owns Enter and Escape.
                  if (e.nativeEvent.isComposing) return;
                  if (e.key === "Enter") {
                    // Enter saves; it never adds a line.
                    e.preventDefault();
                    void saveTitle();
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    cancelTitleEdit();
                  }
                },
                "aria-label": s.callNameLabel,
                "aria-invalid": !!titleError || undefined,
                "aria-describedby": titleError ? titleErrorId : undefined,
                autoFocus: true,
                // While a save runs the typed name can't change (it is what is being saved).
                readOnly: titleSaving,
              };
              return titleIsPhone ? (
                <textarea {...boxProps} rows={1} className={`${styles.titleInput} ${styles.titleTextarea}`} />
              ) : (
                <input {...boxProps} className={styles.titleInput} />
              );
            })()}
            {titleError && <p id={titleErrorId} className={styles.titleError} role="alert" data-testid="call-title-error">{titleError === "empty" ? s.v5.emptyName : s.renameFailed}</p>}
            <div className={styles.titleActions}>
              <Button kind="main" data-call-action="call-title-save" data-testid="call-title-save" busyLabel={titleSaving ? t.welcome.saveChanges : undefined} onClick={() => void saveTitle()}>{t.welcome.saveChanges}</Button>
              <Button kind="plain" data-call-action="call-title-cancel" data-testid="call-title-cancel" aria-disabled={titleSaving || undefined} onClick={cancelTitleEdit}>{s.cancelRename}</Button>
            </div>
          </div>
        ) : (
          <h1 className={styles.title} data-testid="call-title" ref={titleRef} tabIndex={-1}>
            {unbrokenNumbers(call.title || t.myCalls.untitled)}
          </h1>
        )}
        {/* Issue 180: the saved name is read once, politely; the region itself says nothing new. */}
        <span className="visually-hidden" role="status" data-testid="call-title-announce">
          {titleAnnounce}
        </span>
      </div>


      {/* Hit list item 5: one 15px meta line under the title: date/time, length, emailed, hung up. */}
      <div className={styles.metaRow}>
        <div>
        <p className={styles.metaLine} data-testid="call-facts">
          {/* Issue 423: a sample titled from the call says so first; a title that
              already is "Sample call" is not repeated. */}
          {call.demo && call.title !== t.myCalls.sampleTitle ? (
            <span data-testid="sample-label">{`${t.myCalls.sampleTitle} · `}</span>
          ) : null}
          <span>{formatCallFacts(call.startTime, call.length, t)}</span>
          {/* Issue 345: on a sample the title already says what it is, so the meta
              line drops "Sample call" (and, as ever, who it was emailed to). */}
          {!call.demo && helperCanEmail && summaryEmailSent ? (
            <>
              <span aria-hidden="true">{" · "}</span>
              {/* F5: one polite status region for the emailed line. */}
              <span className={styles.emailArea} role="status" data-testid="email-helper-live">
                <HelperEmailStatus testId="email-helper-status" ref={emailSentRef} className={styles.emailedChip}>
                  {t.helperEmail.summaryEmailedTo(helperName)}
                </HelperEmailStatus>
              </span>
            </>
          ) : null}
          {call.hungUp ? (
            <>
              <span aria-hidden="true">{" · "}</span>
              <span data-testid="hung-up-well-done">{t.summary.hungUpMeta}</span>
            </>
          ) : null}
        </p>
        {/* Round 4: the refusal gets its own line below the call facts. */}
        {!summaryBusy && !call.demo &&
        helperCanEmail &&
        !summaryEmailSent &&
        emailLive &&
        !silent &&
        !unchecked &&
        !partly &&
        refusal ? (
          <p className={styles.metaLine} role="status" data-testid="email-helper-blocked">
            {blockedSentence}
          </p>
        ) : null}
      </div>
      </div>

      {!silent && !wideLayout ? (
      <SavedTabs
        label={s.tabsLabel}
        summaryLabel={s.tabSummary}
        everythingLabel={s.tabEverything}
        active={tab}
        onSelect={setTab}
        everythingRef={fullTabRef}
      />
      ) : null}

      <div className={styles.columns}>
        {(wideLayout || tab === "summary") && <div className={styles.sections}>
      {(wideLayout || tab === "summary") && (inlineWriting ? writingView : <>{ordinaryFailure}{secondaryFailure}</>)}

        {!summaryBusy && !silent && (wideLayout || tab === "summary") && <>
          {!showWarnings && !todos.length && !call.about.length && !wordsFailed && !incompleteWords && !ordinaryFailure && !slowSaveFailed && !normalPending && !inlineWriting && <p className={styles.noNotes} data-testid="summary-no-notes">{s.noNotes}</p>}
          {showWarnings ? (
            <section className={styles.section}>
              <h2>{s.v5.warningsTitle}</h2>
              <ul className={styles.warningsList}>
                {call.reasons.map((r) => {
                  // Issue 384: a quote not in the call's words is never shown (the reason stays).
                  const quote = r.quote && isQuoteInText(r.quote, call.fullText) ? r.quote : "";
                  return (
                    <li key={`${r.quote}-${r.why}`}>
                      {quote ? (
                        <>
                          <span className={styles.reasonQuote}>{t.format.quote(quote.endsWith(".") && !quote.endsWith("..") ? quote.slice(0, -1) : quote)}</span>
                          {t.format.colon}{" "}
                        </>
                      ) : null}
                      {r.why}
                    </li>
                  );
                })}
                {call.moreReasons ? <li className={styles.moreWarnings} data-testid="more-warnings">{s.moreWarnings(call.moreReasons)}</li> : null}
              </ul>
              {/* 326: one line for each different source page, in list order. */}
              {factSources(call.reasons).map((f) => (
                <p key={f.sourceUrl} className={styles.factSource} data-testid="fact-source">
                  {t.facts.source}{" "}
                  <a data-call-action={`source-${f.sourceUrl}`} href={f.sourceUrl} target="_blank" rel="noopener noreferrer">
                    {sourceDomain(f.sourceUrl)}
                  </a>{" "}
                  {t.facts.checked.replace("{date}", formatCheckedOn(f.checkedOn, t.format.locale || "en-US"))}
                </p>
              ))}
            </section>
          ) : null}
          {todos.length ? (
            <section className={styles.section}>
              <h2>{s.todoTitle}</h2>
              <ul role="list" className={styles.todoList}>
                {todos.map((item) => (
                  <li key={item}>
                    <label data-call-action={`todo-${item}`}>
                      <input
                        type="checkbox"
                        checked={todoChecked(call.todoStates, item)}
                        onChange={(e) => void toggleTodo(call.id, todoKey(item), e.target.checked)}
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
          {!wordsFailed && call.about.length ? (
            <section className={styles.section}>
              <h2>{s.v5.aboutTitle}</h2>
              <ul>
                {call.about.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </>}
        </div>}
        {!silent && (wideLayout || tab === "full") && <section className={styles.transcript} ref={transcriptRef}>
          <h2 ref={transcriptHeadingRef} tabIndex={-1} className={!wideLayout && reserveTranscriptLine ? "visually-hidden" : undefined}>{s.tabEverything}</h2>
        <div className={styles.transcriptWords}>
          {reserveTranscriptLine && <div className={styles.transcriptSaveStatus}
            aria-live={wideLayout || wordsFailed ? "off" : "polite"} aria-atomic="true">
            <span aria-hidden="true" className={styles.transcriptSaveMeasure}>{s.transcriptSaving}</span>
            <span aria-hidden="true" className={styles.transcriptSaveMeasure}>{s.transcriptMissing}</span>
            {transcriptLine ? <p data-testid="transcript-save-line">{transcriptLine}</p>
              : !wideLayout && <span className="visually-hidden">{s.slowSaveSaved}</span>}
          </div>}
        <TranscriptRows
          className={styles.fullText}
          testId="saved-full-text"
          segments={callSegments(call)}
          quotes={shown !== "ok" ? call.reasons.filter((r) => r.quote && isQuoteInText(r.quote, call.fullText)).map((r) => r.quote) : []}
          voicesNote={t.listening.notes.voicesNote}
        />
        </div>
        </section>}
      </div>
      <span className="visually-hidden" role="status">{summaryCompletionNotice}</span>
      {wordsFailureAnnouncement}
      <span ref={summaryEndRef} className={styles.summaryEnd} aria-hidden="true" />
      {!showDeleteConfirm && <MoreBelow key={`${tab}:${shown}:${summaryBusy}:${showFailureBanner}:${wordsFailed}`} target={summaryEndRef} dock={sampleDockHeight} dockRef={call.demo ? sampleDockRef : summaryEndRef} />}
      {!practiceInline && practiceStart}


      {showDeleteConfirm ? (
        <dialog
          ref={dialogRef}
          className={styles.deleteDialog}
          data-testid="delete-dialog"
          aria-labelledby={deleteTextId}
          onCancel={(e) => {
            // F6: Escape is "Keep it" (and focus goes back to the More button).
            e.preventDefault();
            closeDeleteConfirm();
          }}
          onClose={() => {
            // If the browser closes it anyway (a repeated Escape can't be held), keep the page in
            // step, even mid-delete (the delete still finishes and goes to My calls).
            setShowDeleteConfirm(false);
            focusNext.current = moreRef;
          }}
        >
          <div className={styles.deleteDialogWrap}>
          <div ref={deleteScrollRef} className={styles.deleteDialogScroll}>
          <p id={deleteTextId}>{s.deleteConfirmText}</p>
          {deleteError ? (
            <p className={styles.saveError} role="alert" data-testid="delete-error">
              {SAVE_FAILED}
            </p>
          ) : null}
          {/* Designer ruling (PR 181): "Keep it", the safe choice, comes first (on top when stacked). */}
          <div className={styles.deleteDialogActions}>
            <Button kind="main" data-call-action="delete-keep" data-testid="delete-keep" ref={keepRef} onClick={closeDeleteConfirm}>{s.deleteKeep}</Button>
            <Button kind="plain" data-call-action="delete-confirm" data-testid="delete-confirm" ref={deleteConfirmRef} busyLabel={deleting ? s.deleteConfirm : undefined} onClick={() => void confirmDelete()}>{s.deleteConfirm}</Button>
          </div>
          <span className={styles.summaryEnd} ref={deleteEndRef} aria-hidden="true" />
          </div>
          <MoreBelow target={deleteEndRef} scroller={deleteScrollRef} />
          </div>
        </dialog>
      ) : null}

    </div>
  );
}
