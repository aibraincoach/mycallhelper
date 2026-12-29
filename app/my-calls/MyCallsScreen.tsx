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
import { canListen, fixtureName, microphonePermission } from "@/lib/listening/audio-source";
import { primeDemoAudio } from "@/lib/listening/demo-audio";
import { preloadEarlyAudioWorklet } from "@/lib/listening/early-audio";
import { clearSampleReturn, rememberSampleStart } from "@/lib/listening/sample-return";
import { useHelperEmailLive } from "@/lib/helper-email/display";
import { consentStateFor, ensureHelperInvite, refreshHelperStatus } from "@/lib/helper-email/consent-client";
import { markStartIntent } from "@/lib/listening/start-intent";
import { subscribeEndingSaves } from "@/lib/listening/finish-call";
import { Button } from "@/components/v5/Button";
import { Card } from "@/components/v5/Card";
import { MoreBelow } from "@/components/MoreBelow";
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
  const [helperReadFailed, setHelperReadFailed] = useState(false);
  const [callsReadFailed, setCallsReadFailed] = useState(false);
  const [callsReadAttempt, setCallsReadAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [listNow] = useState(() => new Date());
  // Issue 282: search opens in place from the round search button at every width.
  const [isPhone, setIsPhone] = useState(false);
  const [shortLarge, setShortLarge] = useState(false);
  const [unpinSample, setUnpinSample] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const returnSearchFocus = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);
  const personRowRef = useRef<HTMLAnchorElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  const listEndRef = useRef<HTMLSpanElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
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
  const deleteAllWordsRef = useRef<HTMLDivElement>(null);
  const deleteAllActionsRef = useRef<HTMLDivElement>(null);
  const [deleteAllPinned, setDeleteAllPinned] = useState(false);
  const deleteAllLayoutRef = useRef(false);
  const deleteAllRestoreFocus = useRef<"keep" | "confirm" | null>(null);
  const deleteAllPinReady = useRef(false);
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

  // Keep the existing three-readable-lines rule for short dialog windows.
  // Measure the same content and actions at the same widths in both layouts.
  useLayoutEffect(() => {
    if (!showDeleteAll) {
      deleteAllLayoutRef.current = false;
      deleteAllPinReady.current = false;
      setDeleteAllPinned(false);
      return;
    }
    const dialog = deleteAllDialogRef.current;
    const scroller = deleteAllScrollRef.current;
    const wordsBox = deleteAllWordsRef.current;
    const actions = deleteAllActionsRef.current;
    if (!dialog || !scroller || !wordsBox || !actions) return;
    if (!dialog.open) dialog.showModal();
    const measure = () => {
      const css = getComputedStyle(dialog);
      const root = getComputedStyle(document.documentElement);
      const margin = parseFloat(root.getPropertyValue("--s-2")) || 16;
      const largest = window.innerHeight - 2 * margin
        - parseFloat(css.borderTopWidth) - parseFloat(css.borderBottomWidth);
      const actionsHeight = actions.getBoundingClientRect().height;
      const wordsHeight = wordsBox.getBoundingClientRect().height;
      const scale = parseFloat(root.getPropertyValue("--text-scale")) || 1;
      const pillHeight = Math.max(48, 24 * scale + 19) + 12;
      const rects: { top: number; bottom: number; height: number }[] = [];
      for (const id of [deleteAllTitleId, deleteAllLineId]) {
        const node = document.getElementById(id);
        if (!node) continue;
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const range = document.createRange();
        for (let text = walker.nextNode(); text; text = walker.nextNode()) {
          if (!text.textContent?.trim()) continue;
          range.selectNodeContents(text);
          for (const r of range.getClientRects()) if (r.width > 1 && r.height > 1) rects.push(r);
        }
      }
      const lines: typeof rects = [];
      for (const r of rects.sort((a, b) => a.bottom - b.bottom)) {
        const last = lines.at(-1);
        if (!last || last.bottom - r.top < Math.min(last.height, r.height) / 2) {
          lines.push({ top: r.top, bottom: r.bottom, height: r.height });
        } else {
          last.top = Math.min(last.top, r.top);
          last.bottom = Math.max(last.bottom, r.bottom);
          last.height = last.bottom - last.top;
        }
      }
      const deciding = lines.length ? lines[Math.min(3, lines.length) - 1].bottom - wordsBox.getBoundingClientRect().top : Infinity;
      const room = largest - actionsHeight - (window.innerHeight < 500 ? pillHeight : 0);
      const pinned = wordsHeight + actionsHeight > largest + 0.5 && deciding <= room + 0.5;
      if (pinned === deleteAllLayoutRef.current) return;
      deleteAllRestoreFocus.current = document.activeElement === deleteAllKeepRef.current ? "keep"
        : document.activeElement === deleteAllConfirmRef.current ? "confirm" : null;
      if (!deleteAllErrorRef.current) scroller.scrollTop = 0;
      deleteAllLayoutRef.current = pinned;
      setDeleteAllPinned(pinned);
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [dialog, scroller, wordsBox, actions]) observer.observe(element);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [showDeleteAll, deleteAllCount, deleteAllError, deleteAllTitleId, deleteAllLineId, deleteAllPinned]);

  useLayoutEffect(() => {
    if (!showDeleteAll) return;
    if (!deleteAllPinReady.current) {
      deleteAllPinReady.current = true;
      return;
    }
    const control = deleteAllRestoreFocus.current;
    deleteAllRestoreFocus.current = null;
    if (deleteAllErrorRef.current) scrollDeleteAllErrorIntoView();
    if (control === "keep") deleteAllKeepRef.current?.focus({ preventScroll: true });
    else if (control === "confirm") deleteAllConfirmRef.current?.focus({ preventScroll: true });
    else if (!deleteAllDialogRef.current?.contains(document.activeElement)) deleteAllKeepRef.current?.focus({ preventScroll: true });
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
    window.dispatchEvent(new Event("mch:calls-changed"));
    if (left.length === 0) setFocusEmptyAfterDelete(true);
    else setFocusListAfterDelete(true);
  };

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 599.98px)");
    const apply = () => {
      setIsPhone(mq.matches);
      setShortLarge(mq.matches && window.innerHeight < 600 && Number(document.documentElement.dataset.textStep ?? 0) >= 3);
    };
    apply();
    mq.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    const text = new MutationObserver(apply);
    text.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step"] });
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
      text.disconnect();
    };
  }, []);

  useEffect(() => {
    if (searchOpen) document.getElementById("call-search-input")?.focus();
    else if (returnSearchFocus.current) {
      returnSearchFocus.current = false;
      searchButtonRef.current?.focus();
    }
  }, [searchOpen]);

  useEffect(() => {
    if (isFirstVisitDone()) {
      setGate("home");
      return;
    }
    let cancelled = false;
    // A saved call is enough to enter My calls even if this visit has no
    // persisted onboarding flag (including visitors whose notice is memory-only).
    void getAllCalls().then(all => {
      if (cancelled) return;
      if (all.length > 0) setGate("home");
      else { setGate("welcome"); router.replace("/"); }
    }).catch(() => { if (!cancelled) setGate("home"); });
    return () => { cancelled = true; };
  }, [router]);

  useEffect(() => {
    if (gate !== "home") return;
    let cancelled = false;
    // Issue 345: a sample opened from the list goes back to the list.
    clearSampleReturn();
    let generation = 0;
    const loadCalls = async () => {
      const request = ++generation;
      try {
        const allCalls = await getAllCalls();
        if (cancelled || request !== generation) return;
        setCalls(allCalls);
        setCallsReadFailed(false);
        window.dispatchEvent(new Event("mch:calls-changed"));
        if (hasFinishedRealCall(allCalls)) void askBrowserToKeepCalls();
      } catch {
        if (cancelled || request !== generation) return;
        setCalls(undefined);
        setCallsReadFailed(true);
      }
    };
    // #80: remove an old unfinished sample before showing the list.
    void deleteUnfinishedSamples({ olderThanMs: LEFTOVER_SAMPLE_AGE_MS })
      .catch(() => []).then(() => { if (!cancelled) void loadCalls(); });
    const unsubscribe = subscribeEndingSaves(() => { void loadCalls(); });
    return () => { cancelled = true; unsubscribe(); };
  }, [gate, callsReadAttempt]);

  useEffect(() => {
    if (gate !== "home") return;
    let cancelled = false;
    void getHelper().then(helperRecord => {
      if (cancelled) return;
      setHelper(helperRecord ?? null);
      setHelperReadFailed(false);
      // The row re-reads the answer without blocking the saved calls.
      if (helperRecord) {
        void ensureHelperInvite()
          .then(() => refreshHelperStatus())
          .then(() => getHelper())
          .then(fresh => { if (!cancelled && fresh) setHelper(fresh); })
          .catch(() => {});
      }
    }).catch(() => {
      // An unreadable record is not an absent helper.
      if (!cancelled) { setHelper(undefined); setHelperReadFailed(true); }
    });
    return () => { cancelled = true; };
  }, [gate, callsReadAttempt]);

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

  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!dock) { setDockHeight(0); return; }
    const update = () => {
      const pixels = dock.getBoundingClientRect().height;
      setDockHeight(pixels);
      const height = `${pixels}px`;
      dock.parentElement?.style.setProperty("--v5-calls-dock", height);
      document.documentElement.style.scrollPaddingBottom = height;
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(dock);
    return () => { observer.disconnect(); document.documentElement.style.removeProperty("scroll-padding-bottom"); };
  }, [gate, isPhone]);

  useLayoutEffect(() => {
    const row = personRowRef.current;
    const name = row?.querySelector<HTMLElement>("[data-person-name-line]");
    const change = row?.querySelector<HTMLElement>("[data-person-change]");
    if (!row || !name || !change) return;
    const measure = () => {
      const previous = name.style.whiteSpace;
      name.style.whiteSpace = "nowrap";
      const range = document.createRange();
      range.selectNodeContents(name);
      const nameWidth = range.getBoundingClientRect().width;
      name.style.whiteSpace = previous;
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      row.dataset.stacked = String(nameWidth + gap + change.getBoundingClientRect().width > row.clientWidth + 0.5);
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(row);
    resize.observe(change);
    const settings = new MutationObserver(measure);
    settings.observe(document.documentElement, { attributes: true, attributeFilter: ["data-text-step", "lang"] });
    let active = true;
    void document.fonts.ready.then(() => { if (active) measure(); });
    return () => { active = false; resize.disconnect(); settings.disconnect(); };
  }, [gate, calls, helper, helperReadFailed, emailLive, searchOpen, t]);

  useLayoutEffect(() => {
    const section = emptyListRef.current;
    const dock = dockRef.current;
    if (!shortLarge || !section || !dock) {
      setUnpinSample(false);
      return;
    }
    const sample = document.querySelector<HTMLElement>('[data-testid="try-sample-call"]');
    const heading = section.querySelector("h2");
    if (!sample || !heading) return;
    const measure = () => {
      // Compare with the two-button dock even after moving the sample action,
      // otherwise freeing the heading would immediately pin it again.
      const height = dock.getBoundingClientRect().height +
        (dock.contains(sample) ? 0 : sample.getBoundingClientRect().height + 8);
      const edge = window.innerHeight - height;
      setUnpinSample(heading.getBoundingClientRect().bottom > edge - 64);
    };
    const observer = new ResizeObserver(measure);
    for (const el of [section, dock, sample, heading]) observer.observe(el);
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [gate, calls, shortLarge, unpinSample]);

  if (gate !== "home") return null;

  const loading = calls === undefined;
  const filtered = calls ? searchCalls(calls, search) : [];
  const hasCalls = !loading && !!calls && calls.length > 0;
  const deletableCount = !loading && calls ? calls.filter((call) => !callIsStillRunning(call, Date.now())).length : 0;
  const empty = !loading && !hasCalls && !callsReadFailed;
  const showPerson = hasCalls && (helper !== undefined || helperReadFailed) && !searchOpen;
  const storedConsent = emailLive ? consentStateFor(helper) : undefined;
  const status = storedConsent === "waiting" ? m.v5.waiting : storedConsent === "yes" ? m.v5.yes : storedConsent === "no" ? m.v5.no : null;
  const consentHint = helper && storedConsent === "waiting" ? m.waitingConsent(helper.name)
    : helper && storedConsent === "no" ? m.saidNo(helper.name) : null;
  const oRows = t.welcome.onboarding.rows;
  const emptySteps = [
    { key: "speaker", title: oRows.speaker.title, line: oRows.speaker.line },
    { key: "notes", title: oRows.notes.title, line: oRows.notes.line },
    { key: "stop", title: oRows.stop.title, line: oRows.stop.line },
  ];
  const startButton = <Button kind="main" onClick={() => void startListening()}>{m.startListening}</Button>;
  const sampleButton = <Button kind="plain" href="/demo" data-testid="try-sample-call" onClick={() => {
    primeDemoAudio(); rememberSampleStart(window.location.pathname);
  }}>{m.trySample}</Button>;
  const actions = isPhone ? <>{empty && !(shortLarge && unpinSample) && sampleButton}{startButton}</> : <>{startButton}{empty && sampleButton}</>;
  const deleteAllOne = deleteAllCount === 1;
  const deleteAllActions = <div ref={deleteAllActionsRef} className={styles.deleteDialogActions}>
    <Button kind="main" data-testid="delete-all-keep" ref={deleteAllKeepRef} aria-disabled={deletingAll || undefined} onClick={closeDeleteAll}>{deleteAllOne ? m.deleteAllKeepOne : m.deleteAllKeep}</Button>
    <Button kind="plain" data-testid="delete-all-confirm" ref={deleteAllConfirmRef} aria-busy={deletingAll || undefined} aria-disabled={deletingAll || undefined} onClick={() => void confirmDeleteAll()}>{deleteAllOne ? m.deleteAllConfirmOne : m.deleteAllConfirm}</Button>
  </div>;

  return (
    <div className={styles.shell} data-v5-screen="" data-testid="my-calls-screen" data-has-calls={hasCalls ? "true" : "false"} data-empty={empty ? "true" : undefined}>
      <div className={styles.topRow}>
        <h1 className={styles.sectionTitle}>{m.title}</h1>
        <div className={styles.topActions}>
          {hasCalls && (calls?.length ?? 0) >= 6 && !searchOpen && <button type="button" className={styles.textLink} data-testid="search-button" ref={searchButtonRef} onClick={() => setSearchOpen(true)}>{m.v5.search}</button>}
          {!isPhone && <div className={styles.startInline} data-testid="start-card">{actions}</div>}
        </div>
      </div>
      {searchOpen && <div className={styles.searchHeader} data-testid="search-open">
        <CallSearch value={search} onChange={setSearch} />
        <button type="button" className={styles.textLink} onClick={() => { returnSearchFocus.current = true; setSearchOpen(false); setSearch(""); }}>{m.v5.close}</button>
      </div>}
      <div className={styles.scrollArea} data-testid="call-list" ref={listRef} tabIndex={-1}>
        {callsReadFailed && <Card tone="plain" className={styles.readFailed} data-testid="calls-read-failed" role="alert">
          <h2>{m.v5.readFailedTitle}</h2>
          <p>{m.v5.readFailed}</p>
          <Button kind="plain" onClick={() => setCallsReadAttempt(attempt => attempt + 1)}>{t.problems.tryAgain}</Button>
        </Card>}
        {empty && <section ref={emptyListRef} className={styles.emptySteps} data-testid="call-list-empty" tabIndex={-1} aria-label={t.welcome.onboarding.howTitle}>
          <h2>{m.v5.emptyTitle}</h2>
          <ol role="list" className={styles.emptyStepList}>
            {emptySteps.map((step, index) => <li key={step.key} className={styles.emptyStep} data-testid={`empty-step-${step.key}`}>
              <span className={styles.emptyStepNum} aria-hidden="true">{index + 1}</span>
              <div><p className={styles.emptyStepTitle} data-more-below-heading="">{step.title}</p><p className={styles.emptyStepLine}>{step.line}</p></div>
            </li>)}
          </ol>
          {shortLarge && unpinSample && <div className={styles.inlineSample}>{sampleButton}</div>}
        </section>}
        {showPerson && <Link href="/?mode=edit" ref={personRowRef} className={styles.personRow} data-testid="helper-line" data-has-person={helper ? "true" : helperReadFailed ? "unreadable" : "false"}>
          <span className={styles.personText}>
            {helper || helperReadFailed ? <span data-person-name-line="">
              <span className={styles.personLabel}>{m.v5.person} · </span>
              {helper ? helper.name : m.v5.personUnreadable}
              {status && <span className={styles.personStatus}>{` · ${status}`}</span>}
            </span> : <span className={styles.personAction}>{m.personAdd}</span>}
            {helper ? (emailLive && <>
              {helper.email.trim() && <span className={styles.personEmail}>{helper.email}</span>}
              {consentHint && <span className={styles.personLine2}>{consentHint}</span>}
            </>) : null}
          </span>
          {(helper || helperReadFailed) && <span className={styles.personAction} data-person-change="">{m.change}</span>}
        </Link>}
        {hasCalls && <CallList calls={filtered} searchQuery={search} now={listNow} />}
        {deletableCount > 0 && <button type="button" className={`${styles.textLink} ${styles.deleteAllCalls}`} data-testid="delete-all-calls" ref={deleteAllButtonRef} onClick={() => void openDeleteAll()}>{m.deleteAllCalls}</button>}
        <span className={styles.listEnd} ref={listEndRef} aria-hidden="true" />
      </div>
      {isPhone && !showDeleteAll && <MoreBelow key={`${empty}:${hasCalls}:${callsReadFailed}:${searchOpen}`} target={listEndRef} dock={dockHeight} dockRef={dockRef} v5 />}
      {isPhone && <section ref={dockRef} className={styles.startCard} data-testid="start-card">{actions}</section>}
      {showDeleteAll && calls && <dialog ref={deleteAllDialogRef} className={styles.deleteDialog} data-testid="delete-all-dialog" data-pinned={deleteAllPinned} aria-labelledby={deleteAllTitleId} aria-describedby={deleteAllLineId}
        onCancel={e => { e.preventDefault(); if (!deletingAll) closeDeleteAll(); }} onClose={() => setShowDeleteAll(false)}>
        <div className={styles.deleteDialogWrap}>
          <div ref={deleteAllScrollRef} className={styles.deleteDialogScroll} data-testid="delete-all-scroll">
            <div ref={deleteAllWordsRef} className={styles.deleteDialogWords}>
              <h2 id={deleteAllTitleId}>{deleteAllOne ? m.deleteAllTitleOne : m.deleteAllTitle}</h2>
              <p id={deleteAllLineId}>{deleteAllOne ? m.deleteAllLineOne : m.deleteAllLine(deleteAllCount)}</p>
              {deleteAllError && <p ref={deleteAllErrorRef} className={styles.deleteAllError} role="alert" data-testid="delete-all-error" data-pill-keep>{SAVE_FAILED}</p>}
            </div>
            {!deleteAllPinned && deleteAllActions}
            <span ref={deleteAllEndRef} className={styles.listEnd} aria-hidden="true" />
          </div>
          <MoreBelow target={deleteAllEndRef} scroller={deleteAllScrollRef} v5 />
        </div>
        {deleteAllPinned && <div data-testid="delete-all-pin" className={styles.deleteDialogPin}>{deleteAllActions}</div>}
      </dialog>}
    </div>
  );
}
