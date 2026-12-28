"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CallList } from "@/app/calls/CallList";
import { CallSearch } from "@/app/calls/CallSearch";
import { searchCalls } from "@/lib/calls/search";
import { callIsStillRunning, deleteAllCalls, deleteUnfinishedSamples, getAllCalls, getHelper, LEFTOVER_SAMPLE_AGE_MS, type CallRecord, type HelperRecord } from "@/lib/db";
import { SAVE_FAILED } from "@/lib/summary/display";
import { askBrowserToKeepCalls, hasFinishedRealCall } from "@/lib/keep-calls";
import { isFirstVisitDone } from "@/lib/firstVisit";
import { PHONE_QUERY } from "@/lib/phone-query";
import { canListen, fixtureName, microphonePermission } from "@/lib/listening/audio-source";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { preloadEarlyAudioWorklet } from "@/lib/listening/early-audio";
import { clearSampleReturn, rememberSampleStart } from "@/lib/listening/sample-return";
import { useHelperEmailLive } from "@/lib/helper-email/display";
import { consentStateFor, ensureHelperInvite, refreshHelperStatus } from "@/lib/helper-email/consent-client";
import { MoreBelow } from "@/components/MoreBelow";
import { markStartIntent } from "@/lib/listening/start-intent";
import { HugLabel } from "@/components/HugLabel";
import { GreenWaveIcon } from "./icons";
import { useT } from "@/lib/i18n/react";
import styles from "./my-calls.module.css";

export function MyCallsScreen() {
  const t = useT();
  const m = t.myCalls;
  const emailLive = useHelperEmailLive();
  const router = useRouter();
  const [gate, setGate] = useState<"checking" | "welcome" | "home">("checking");
  const [helper, setHelper] = useState<HelperRecord | null | undefined>(undefined);
  const [calls, setCalls] = useState<CallRecord[] | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [listNow] = useState(() => new Date());
  // Issue 282: search opens in place from the round search button at every width.
  const [isPhone, setIsPhone] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const firstRowTopRef = useRef<HTMLSpanElement>(null);
  const emptyEndRef = useRef<HTMLSpanElement>(null);
  const emptyListRef = useRef<HTMLElement>(null);
  const [showDeleteAll, setShowDeleteAll] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);
  const [deleteAllError, setDeleteAllError] = useState(false);
  const [deleteAllCount, setDeleteAllCount] = useState(0);
  const [focusEmptyAfterDelete, setFocusEmptyAfterDelete] = useState(false);
  const [focusListAfterDelete, setFocusListAfterDelete] = useState(false);
  const [focusDeleteAllAfterFail, setFocusDeleteAllAfterFail] = useState(false);
  const deleteAllTitleId = useId();
  const deleteAllLineId = useId();
  const deleteAllDialogRef = useRef<HTMLDialogElement>(null);
  const deleteAllKeepRef = useRef<HTMLButtonElement>(null);
  const deleteAllConfirmRef = useRef<HTMLButtonElement>(null);
  const deleteAllButtonRef = useRef<HTMLButtonElement>(null);
  const deleteAllScrollRef = useRef<HTMLDivElement>(null);
  const deleteAllEndRef = useRef<HTMLSpanElement>(null);
  const deleteAllErrorRef = useRef<HTMLParagraphElement>(null);
  const deleteAllLayoutRef = useRef({ pinned: false });
  const deleteAllRestoreFocus = useRef<"keep" | "confirm" | null>(null);
  const deleteAllPinReady = useRef(false);
  const [deleteAllPinned, setDeleteAllPinned] = useState(false);

  const scrollDeleteAllErrorIntoView = () => {
    const scroller = deleteAllScrollRef.current;
    const error = deleteAllErrorRef.current;
    if (!scroller || !error) return;
    // One rule for every case: put the error at the top of the box. The browser
    // stops at the end by itself, so a pinned dialog still shows the whole line.
    if (scroller.scrollHeight <= scroller.clientHeight) return;
    const box = scroller.getBoundingClientRect();
    const line = error.getBoundingClientRect();
    scroller.scrollTop += line.top - box.top;
  };

  // Pin the confirm buttons only while the words overflow and three lines of
  // the title and words still fit. Upright windows use the buttons; short
  // windows use the pill. The sizes used here do not change with the pin, so
  // the dialog cannot flip back and forth.
  useLayoutEffect(() => {
    if (!showDeleteAll) {
      deleteAllLayoutRef.current = { pinned: false };
      deleteAllPinReady.current = false;
      setDeleteAllPinned(false);
      return;
    }
    const dialog = deleteAllDialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    const el = deleteAllScrollRef.current;
    if (!el) return;
    const check = () => {
      const css = getComputedStyle(dialog ?? el);
      const padY = (parseFloat(css.paddingTop) || 0) + (parseFloat(css.paddingBottom) || 0);
      const borderY = (parseFloat(css.borderTopWidth) || 0) + (parseFloat(css.borderBottomWidth) || 0);
      // CSS max-height is calc(100% - 2 * --space-2). Chromium reports that as
      // the calc text, so the largest inner height comes from the window.
      const space2 = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-2")) || 8;
      const largestInner = window.innerHeight - 2 * space2 - padY - borderY;
      const actions = deleteAllKeepRef.current?.parentElement ?? null;
      const pin = dialog?.querySelector<HTMLElement>("[data-testid='delete-all-pin']") ?? null;
      const pinPad = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-3")) || 12;
      const buttonsH = pin
        ? pin.getBoundingClientRect().height
        : (actions?.getBoundingClientRect().height ?? 0) + pinPad;
      const words = document.getElementById(deleteAllLineId);
      const title = document.getElementById(deleteAllTitleId);
      const error = dialog?.querySelector<HTMLElement>("[data-testid='delete-all-error']") ?? null;
      const titleGap = title ? parseFloat(getComputedStyle(title).marginBottom) || 0 : 0;
      const wordsH = (title?.offsetHeight ?? 0) + titleGap + (words?.offsetHeight ?? 0) + (error?.offsetHeight ?? 0);
      const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-3")) || 12;
      const overflows = wordsH + gap + buttonsH > largestInner + 0.5;
      const html = document.documentElement;
      const scale = parseFloat(getComputedStyle(html).getPropertyValue("--text-scale")) || 1;
      const pill = Math.max(44, Math.min(16 * scale, 20) * 1.2 + 19) + 12;
      const content = el.firstElementChild;
      const contentTop = content?.getBoundingClientRect().top ?? 0;
      const seen: { top: number; bottom: number; height: number }[] = [];
      for (const nodeEl of [title, words]) {
        if (!nodeEl) continue;
        const walker = document.createTreeWalker(nodeEl, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (!node.textContent?.trim()) continue;
          range.selectNodeContents(node);
          for (const r of range.getClientRects()) {
            if (r.width > 1 && r.height > 1) seen.push({ top: r.top, bottom: r.bottom, height: r.height });
          }
        }
      }
      const lines: { top: number; bottom: number; height: number }[] = [];
      for (const r of seen.sort((a, b) => a.bottom - b.bottom)) {
        const last = lines[lines.length - 1];
        if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) {
          lines.push({ ...r });
        } else {
          last.top = Math.min(last.top, r.top);
          last.bottom = Math.max(last.bottom, r.bottom);
          last.height = last.bottom - last.top;
        }
      }
      const deciding = lines.length === 0 ? Number.POSITIVE_INFINITY : lines[Math.min(3, lines.length) - 1].bottom - contentTop;
      // innerHeight >= 500: third line above the buttons. Under 500: above the pill.
      const room = window.innerHeight >= 500 ? largestInner - buttonsH : largestInner - buttonsH - pill;
      const pinned = overflows && deciding <= room + 0.5;
      const previous = deleteAllLayoutRef.current;
      if (pinned === previous.pinned) return;
      deleteAllRestoreFocus.current = document.activeElement === deleteAllKeepRef.current
        ? "keep"
        : document.activeElement === deleteAllConfirmRef.current ? "confirm" : null;
      // The title stays at the top, unless a failed delete is showing: then the error stays in view.
      if (!deleteAllErrorRef.current) el.scrollTop = 0;
      deleteAllLayoutRef.current = { pinned };
      setDeleteAllPinned(pinned);
    };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    if (dialog) ro.observe(dialog);
    if (deleteAllKeepRef.current?.parentElement) ro.observe(deleteAllKeepRef.current.parentElement);
    window.addEventListener("resize", check);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", check);
    };
  }, [showDeleteAll, deleteAllCount, deleteAllError, deleteAllLineId, deleteAllTitleId, deleteAllPinned]);

  useLayoutEffect(() => {
    if (!showDeleteAll) {
      deleteAllPinReady.current = false;
      return;
    }
    // The first commit still has the pre-pin buttons. Restore only after they move.
    if (!deleteAllPinReady.current) {
      deleteAllPinReady.current = true;
      return;
    }
    const control = deleteAllRestoreFocus.current;
    deleteAllRestoreFocus.current = null;
    if (deleteAllErrorRef.current) scrollDeleteAllErrorIntoView();
    else if (deleteAllScrollRef.current) deleteAllScrollRef.current.scrollTop = 0;
    if (control === "keep") deleteAllKeepRef.current?.focus({ preventScroll: true });
    else if (control === "confirm") deleteAllConfirmRef.current?.focus({ preventScroll: true });
    else if (!deleteAllDialogRef.current?.contains(document.activeElement)) {
      deleteAllKeepRef.current?.focus({ preventScroll: true });
    }
  }, [deleteAllPinned, showDeleteAll]);

  useEffect(() => {
    preloadEarlyAudioWorklet();
  }, []);

  useEffect(() => {
    if (!showDeleteAll) return;
    const dialog = deleteAllDialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    if (deleteAllScrollRef.current) deleteAllScrollRef.current.scrollTop = 0;
    deleteAllKeepRef.current?.focus({ preventScroll: true });
  }, [showDeleteAll]);

  useEffect(() => {
    if (!showDeleteAll) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const dialog = deleteAllDialogRef.current;
      if (!dialog) return;
      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'),
      ).filter((el) => el.getClientRects().length > 0 && el.tabIndex !== -1);
      if (!focusables.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = !!active && focusables.includes(active);
      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showDeleteAll]);

  useLayoutEffect(() => {
    if (!showDeleteAll || !deletingAll) return;
    // Both buttons are disabled while the delete runs, so focus stays on the dialog.
    deleteAllDialogRef.current?.focus();
  }, [showDeleteAll, deletingAll]);

  useEffect(() => {
    if (!focusEmptyAfterDelete) return;
    emptyListRef.current?.focus();
    setFocusEmptyAfterDelete(false);
  }, [focusEmptyAfterDelete, calls]);

  useEffect(() => {
    if (!focusListAfterDelete) return;
    listRef.current?.focus();
    setFocusListAfterDelete(false);
  }, [focusListAfterDelete, calls]);

  useLayoutEffect(() => {
    if (!showDeleteAll || !deleteAllError) return;
    scrollDeleteAllErrorIntoView();
  }, [showDeleteAll, deleteAllError, deleteAllPinned]);

  useEffect(() => {
    if (!focusDeleteAllAfterFail || deletingAll) return;
    // Keep the present focus target, without letting the browser scroll the error away.
    deleteAllConfirmRef.current?.focus({ preventScroll: true });
    scrollDeleteAllErrorIntoView();
    setFocusDeleteAllAfterFail(false);
  }, [focusDeleteAllAfterFail, deletingAll, deleteAllError]);

  const closeDeleteAll = () => {
    if (deletingAll) return;
    deleteAllDialogRef.current?.close();
    setShowDeleteAll(false);
    setDeleteAllError(false);
    deleteAllButtonRef.current?.focus();
  };

  const openDeleteAll = async () => {
    let all = calls ?? [];
    try {
      all = await getAllCalls();
      setCalls(all);
    } catch {
      // The press still opens with the calls already on screen.
    }
    const count = all.filter((call) => !callIsStillRunning(call, Date.now())).length;
    if (count === 0) return;
    setDeleteAllCount(count);
    setDeleteAllError(false);
    setShowDeleteAll(true);
  };

  const confirmDeleteAll = async () => {
    if (deletingAll) return;
    setDeletingAll(true);
    setDeleteAllError(false);
    try {
      await deleteAllCalls();
    } catch {
      setDeletingAll(false);
      setDeleteAllError(true);
      setFocusDeleteAllAfterFail(true);
      return;
    }
    deleteAllDialogRef.current?.close();
    setShowDeleteAll(false);
    setDeletingAll(false);
    let left: CallRecord[];
    try {
      left = await getAllCalls();
    } catch {
      left = (calls ?? []).filter((call) => callIsStillRunning(call, Date.now()));
    }
    setCalls(left);
    if (left.length === 0) setFocusEmptyAfterDelete(true);
    else setFocusListAfterDelete(true);
  };

  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const apply = () => setIsPhone(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (searchOpen) document.getElementById("call-search-input")?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (isFirstVisitDone()) {
      setGate("home");
    } else {
      setGate("welcome");
      router.replace("/");
    }
  }, [router]);

  useEffect(() => {
    if (gate !== "home") return;
    let cancelled = false;
    // Issue 345: a sample opened from the list goes back to the list.
    clearSampleReturn();
    // #80: a sample left in a closed tab would hide "Try a sample call".
    const calls = deleteUnfinishedSamples({ olderThanMs: LEFTOVER_SAMPLE_AGE_MS })
      .catch(() => [])
      .then(() => getAllCalls());
    Promise.all([getHelper(), calls])
      .then(([helperRecord, allCalls]) => {
        if (!cancelled) {
          setHelper(helperRecord ?? null);
          setCalls(allCalls);
          // Issue 393: ask only on My calls, and only after a finished real call.
          if (hasFinishedRealCall(allCalls)) void askBrowserToKeepCalls();
          // Issue 328 PR (2): once for a helper saved before this change, when
          // the app opens; then the state while waiting or yes. Never blocks
          // the screen: the row re-reads the record when the answers land.
          if (helperRecord) {
            void ensureHelperInvite()
              .then(() => refreshHelperStatus())
              .then(() => getHelper())
              .then((fresh) => {
                if (!cancelled && fresh) setHelper(fresh);
              })
              .catch(() => {});
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHelper(null);
          setCalls([]);
        }
      });
  }, [gate]);

  const startListening = async () => {
    const fixture = process.env.NODE_ENV !== "production" ? fixtureName(window.location.search) : null;
    if (fixture) {
      router.push(`/listening?audioSource=fixture:${fixture}`);
      return;
    }
    if (!canListen()) {
      router.push("/problem?kind=e");
      return;
    }
    const permission = await microphonePermission();
    if (permission === "granted") {
      markStartIntent(); // issue 166: this press is the consent
      router.push("/listening");
      return;
    }
    router.push("/allow-microphone");
  };

  if (gate !== "home") return null;

  const loading = helper === undefined || calls === undefined;
  const filtered = calls ? searchCalls(calls, search) : [];
  const hasCalls = !loading && !!calls && calls.length > 0;
  const deletableCount = !loading && calls ? calls.filter((call) => !callIsStillRunning(call, Date.now())).length : 0;
  const empty = !loading && !hasCalls;
  const showPerson = !loading && (hasCalls || !!helper);
  // The row names what the person is for. With no address on file (for example
  // saved while email was off) nothing would be sent, so the row uses the
  // "call" words.
  const personLine1 = helper ? helper.name : m.personAdd;
  // Issue 328 PR (2), designer round 2 (b): while the helper hasn't answered,
  // and after a no, row line 2 says so. Yes, unknown or switched off: as
  // today. The stored state counts only for the current address (round 2.3,
  // 2.7).
  const storedConsent = consentStateFor(helper);
  const consentLine2 =
    helper && storedConsent === "waiting"
      ? m.waitingConsent(helper.name)
      : helper && storedConsent === "no"
        ? m.saidNo(helper.name)
        : null;
  const personLine2 =
    consentLine2 ??
    (helper
      ? emailLive && helper.email.trim()
        ? m.personSavedEmail
        : m.personSavedCall
      : emailLive
        ? m.personAddEmail
        : m.personAddCall);
  const oRows = t.welcome.onboarding.rows;
  const emptySteps = [
    { key: "speaker", title: oRows.speaker.title, line: oRows.speaker.line },
    { key: "notes", title: oRows.notes.title, line: oRows.notes.line },
    { key: "stop", title: oRows.stop.title, line: oRows.stop.line },
  ];

  const startButton = (
    <button type="button" className={styles.startButton} onClick={() => void startListening()}>
      <GreenWaveIcon className={styles.waveIcon} />
      <HugLabel>{m.startListening}</HugLabel>
    </button>
  );

  const deleteAllOne = deleteAllCount === 1;
  const deleteAllActions = (
    <>
      {/* Designer ruling (comment 8098440652): Keep, the safe choice, comes first. */}
      <div className={styles.deleteDialogActions}>
        <button
          type="button"
          className={`button button-primary ${styles.deleteAllKeep}`}
          data-testid="delete-all-keep"
          ref={deleteAllKeepRef}
          disabled={deletingAll}
          onClick={closeDeleteAll}
        >
          {deleteAllOne ? m.deleteAllKeepOne : m.deleteAllKeep}
        </button>
        <button
          type="button"
          className={styles.deleteAllConfirm}
          data-testid="delete-all-confirm"
          ref={deleteAllConfirmRef}
          disabled={deletingAll}
          aria-busy={deletingAll || undefined}
          onClick={() => void confirmDeleteAll()}
        >
          {deleteAllOne ? m.deleteAllConfirmOne : m.deleteAllConfirm}
        </button>
      </div>
    </>
  );

  return (
    <div className={styles.shell} data-testid="my-calls-screen" data-has-calls={hasCalls ? "true" : "false"} data-empty={empty ? "true" : undefined}>
      {/* Granola home: serif title top-left, search, "Your person" and Start listening on the
          right (Aa floats beside them). On phones Start listening is pinned at the bottom.
          On empty My calls, the person button stays hidden until the first call exists. */}
      {searchOpen ? (
        <div className={styles.searchHeader} data-testid="search-open">
          <CallSearch value={search} onChange={setSearch} />
          <button
            type="button"
            className={`text-button ${styles.searchCancel}`}
            onClick={() => {
              setSearchOpen(false);
              setSearch("");
            }}
          >
            {m.searchCancel}
          </button>
        </div>
      ) : (
        <div className={`${styles.topRow} ${showPerson || hasCalls ? styles.topRowWithActions : ""}`}>
          <h1 className={styles.sectionTitle}>{m.title}</h1>
          {showPerson || hasCalls || !isPhone ? (
            <div className={styles.topActions}>
              {hasCalls ? (
                <button
                  type="button"
                  className={styles.roundButton}
                  data-testid="search-button"
                  onClick={() => setSearchOpen(true)}
                >
                  <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
                    <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
                    <path d="M13 13l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                  <span className="visually-hidden">{m.searchLabel}</span>
                </button>
              ) : null}
              {!isPhone ? <span className={styles.startInline} data-testid="start-card">{startButton}</span> : null}
            </div>
          ) : null}
        </div>
      )}
      {isPhone ? (
        <section className={styles.startCard} data-testid="start-card">
          {startButton}
        </section>
      ) : null}
      <div className={styles.scrollArea} data-testid="call-list" ref={listRef} tabIndex={-1}>
        {/* Issue 467: the three steps scroll with everything else, so the pill can say there is more. */}
        {!loading && !hasCalls ? (
          <section ref={emptyListRef} className={styles.emptySteps} data-testid="call-list-empty" tabIndex={-1} aria-label={t.welcome.onboarding.howTitle}>
            <ol role="list" className={styles.emptyStepList}>
              {emptySteps.map((step, index) => (
                <li key={step.key} className={styles.emptyStep} data-testid={`empty-step-${step.key}`}>
                  <span className={styles.emptyStepNum} aria-hidden="true">
                    {index + 1}
                  </span>
                  <div className={styles.emptyStepText}>
                    <p className={styles.emptyStepTitle}>{step.title}</p>
                    <p className={styles.emptyStepLine}>{step.line}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
        {/* One brown row says what the person is for. It is the first item of the
            scrolling list, so it scrolls away with the calls. It shows when there
            are calls or a saved person, never while searching. */}
        {showPerson && !searchOpen ? (
          <Link
            href="/welcome?mode=edit"
            className={styles.personRow}
            data-testid="helper-line"
            data-has-person={helper ? "true" : "false"}
          >
            <span className={styles.personCircle} aria-hidden="true">
              {helper ? helper.name.trim().charAt(0).toUpperCase() : "+"}
            </span>
            <span className={styles.personText}>
              <span className={styles.personLine1}>{personLine1}</span>
              <span className={styles.personLine2}>{personLine2}</span>
            </span>
            <span className={styles.personChev} aria-hidden="true">›</span>
            {helper ? <span className="visually-hidden">{m.change}</span> : null}
          </Link>
        ) : null}
        {!loading && hasCalls ? (
          <CallList
            calls={filtered}
            searchQuery={search}
            now={listNow}
            firstRowTopRef={showPerson && !searchOpen ? firstRowTopRef : null}
          />
        ) : null}
        {!loading && deletableCount > 0 ? (
          <button
            type="button"
            className={`text-button ${styles.deleteAllCalls}`}
            data-testid="delete-all-calls"
            ref={deleteAllButtonRef}
            onClick={() => void openDeleteAll()}
          >
            {m.deleteAllCalls}
          </button>
        ) : null}
        {!loading && !hasCalls ? (
          <p className={styles.emptySampleRow}>
            {/* #80: create the sample's audio inside the press (needed on Safari). */}
            <Link href="/demo" className="text-link" data-testid="try-sample-call" onClick={() => {primeDemoAudio(); rememberSampleStart(window.location.pathname)}}>
              {m.trySample}
            </Link>
            <span ref={emptyEndRef} className={styles.firstRowTop} aria-hidden="true" />
          </p>
        ) : null}
      </div>
      {/* The list pill: only while the person row shows and there are calls to
          reach. It may lie over the row's second line; nothing moves. */}
      {showPerson && !searchOpen && !loading && hasCalls ? (
        <div className={styles.pillAnchor}>
          <MoreBelow target={firstRowTopRef} scroller={listRef} over />
        </div>
      ) : null}
      {empty ? (
        <div className={styles.emptyPill}>
          <MoreBelow target={emptyEndRef} scroller={listRef} />
        </div>
      ) : null}
      {showDeleteAll && calls ? (
        <dialog
          ref={deleteAllDialogRef}
          className={styles.deleteDialog}
          data-testid="delete-all-dialog"
          data-pinned={deleteAllPinned ? "true" : "false"}
          aria-labelledby={deleteAllTitleId}
          aria-describedby={deleteAllLineId}
          onCancel={(e) => {
            e.preventDefault();
            if (deletingAll) return;
            closeDeleteAll();
          }}
          onClose={() => {
            setShowDeleteAll(false);
          }}
        >
          <div className={styles.deleteDialogScrollWrap}>
            <div ref={deleteAllScrollRef} className={styles.deleteDialogScroll} data-testid="delete-all-scroll">
              <div className={styles.deleteDialogContent}>
                <p id={deleteAllTitleId} className={styles.deleteAllTitle}>
                  {deleteAllCount === 1 ? m.deleteAllTitleOne : m.deleteAllTitle}
                </p>
                <p id={deleteAllLineId}>{deleteAllCount === 1 ? m.deleteAllLineOne : m.deleteAllLine(deleteAllCount)}</p>
                {deleteAllError ? (
                  <p ref={deleteAllErrorRef} className={styles.deleteAllError} role="alert" data-testid="delete-all-error" data-pill-keep>
                    {SAVE_FAILED}
                  </p>
                ) : null}
                {deleteAllPinned ? null : deleteAllActions}
                <span ref={deleteAllEndRef} className={styles.deleteDialogEnd} aria-hidden="true" />
              </div>
            </div>
            <MoreBelow target={deleteAllEndRef} scroller={deleteAllScrollRef} />
          </div>
          {deleteAllPinned ? (
            <div className={styles.deleteDialogPin} data-testid="delete-all-pin">
              {deleteAllActions}
            </div>
          ) : null}
        </dialog>
      ) : null}
    </div>
  );
}
