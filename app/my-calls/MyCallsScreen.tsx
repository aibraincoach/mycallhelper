"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CallList } from "@/app/calls/CallList";
import { CallSearch } from "@/app/calls/CallSearch";
import { searchCalls } from "@/lib/calls/search";
import { deleteUnfinishedSamples, getAllCalls, getHelper, LEFTOVER_SAMPLE_AGE_MS, type CallRecord, type HelperRecord } from "@/lib/db";
import { isFirstVisitDone } from "@/lib/firstVisit";
import { canListen, fixtureName, microphonePermission } from "@/lib/listening/audio-source";
import { markStartIntent } from "@/lib/listening/start-intent";
import { GreenWaveIcon } from "./icons";
import { useT } from "@/lib/i18n/react";
import styles from "./my-calls.module.css";

export function MyCallsScreen() {
  const t = useT();
  const m = t.myCalls;
  const router = useRouter();
  const [gate, setGate] = useState<"checking" | "welcome" | "home">("checking");
  const [helper, setHelper] = useState<HelperRecord | null | undefined>(undefined);
  const [calls, setCalls] = useState<CallRecord[] | undefined>(undefined);
  const [search, setSearch] = useState("");
  const [listNow] = useState(() => new Date());

  useEffect(() => {
    if (isFirstVisitDone()) {
      setGate("home");
    } else {
      setGate("welcome");
      router.replace("/welcome");
    }
  }, [router]);

  useEffect(() => {
    if (gate !== "home") return;
    let cancelled = false;
    // #80: a sample left in a closed tab would hide "Try a sample call".
    const calls = deleteUnfinishedSamples({ olderThanMs: LEFTOVER_SAMPLE_AGE_MS })
      .catch(() => [])
      .then(() => getAllCalls());
    Promise.all([getHelper(), calls])
      .then(([helperRecord, allCalls]) => {
        if (!cancelled) {
          setHelper(helperRecord ?? null);
          setCalls(allCalls);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHelper(null);
          setCalls([]);
        }
      });
    return () => {
      cancelled = true;
    };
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

  return (
    <div className={styles.shell} data-testid="my-calls-screen">
      {/* Granola-style home: the serif title comes first, then the one main action, then the list. */}
      <h1 className={styles.sectionTitle}>{m.title}</h1>
      <section className={styles.startCard} data-testid="start-card">
        <button type="button" className={styles.startButton} onClick={() => void startListening()}>
          <GreenWaveIcon className={styles.waveIcon} />
          {m.startListening}
        </button>
        <p className={styles.onCallTip}>{m.onCallTip}</p>
      </section>
      {/* Owner: "Add your person" meant nothing. Plain words, one line saying why, and
          below the main action so Start listening is the first thing on the screen. */}
      <Link
        href="/welcome?mode=edit"
        className={styles.personRow}
        data-testid="helper-line"
        aria-busy={loading}
        data-loading={loading ? "true" : "false"}
        data-has-person={helper ? "true" : "false"}
      >
        {loading ? null : (
          <>
            <span className={styles.personAvatar} aria-hidden="true">
              {helper ? [...helper.name.trim()][0]?.toUpperCase() ?? "" : "+"}
            </span>
            <span className={styles.personText}>
              {helper ? (
                <>
                  <span className={styles.personLabel}>{m.yourPerson}</span>
                  <strong className={styles.personName}>{helper.name}</strong>
                </>
              ) : (
                <>
                  <strong className={styles.personName}>{m.addPerson}</strong>
                  <span className={styles.personWhy}>{m.addPersonWhy}</span>
                </>
              )}
            </span>
            <svg className={styles.personChevron} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
              <path d="M7.5 4.5l5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </>
        )}
      </Link>
      {/* Issue 263: nothing to search until there is at least one saved call. */}
      {!loading && calls && calls.length > 0 ? <CallSearch value={search} onChange={setSearch} /> : null}
      {!loading ? <CallList calls={filtered} searchQuery={search} now={listNow} /> : null}
      <footer className={styles.footer}>
        <Link href="/welcome" className="text-link" data-testid="how-to-use">
          {m.howToUse}
        </Link>
      </footer>
    </div>
  );
}