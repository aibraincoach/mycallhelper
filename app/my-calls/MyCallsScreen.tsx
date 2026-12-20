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
import { useHelperEmailLive } from "@/lib/helper-email/display";
import { markStartIntent } from "@/lib/listening/start-intent";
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
  // Designer 19:22Z: on phones the search box is closed until the round search button opens it
  // in place of the title; on iPad and laptop it sits under the title.
  const [isPhone, setIsPhone] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 499.98px)");
    const apply = () => setIsPhone(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (isPhone && searchOpen) document.getElementById("call-search-input")?.focus();
  }, [isPhone, searchOpen]);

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
  const why = emailLive ? m.addPersonWhy : m.addPersonWhyNoEmail;

  return (
    <div className={styles.shell} data-testid="my-calls-screen">
      {/* Granola home: serif title top-left, round search and person buttons top-right (Aa
          floats beside them), then the one main action, then the date-grouped call list. */}
      {isPhone && searchOpen ? (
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
        <div className={styles.topRow}>
          <h1 className={styles.sectionTitle}>{m.title}</h1>
          <div className={styles.topActions}>
            {hasCalls ? (
              <button
                type="button"
                className={styles.roundButton}
                data-testid="search-button"
                onClick={() => {
                  if (isPhone) setSearchOpen(true);
                  else document.getElementById("call-search-input")?.focus();
                }}
              >
                <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
                  <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
                  <path d="M13 13l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
                <span className="visually-hidden">{m.searchLabel}</span>
              </button>
            ) : null}
            <Link
              href="/welcome?mode=edit"
              className={styles.roundButton}
              data-testid="helper-line"
              aria-busy={loading}
              data-loading={loading ? "true" : "false"}
              data-has-person={helper ? "true" : "false"}
            >
              {loading ? null : (
                <>
                  <span aria-hidden="true">{helper ? [...helper.name.trim()][0]?.toUpperCase() ?? "" : "+"}</span>
                  <span className="visually-hidden">{helper ? `${m.yourPerson} ${helper.name}` : `${m.addPerson} ${why}`}</span>
                </>
              )}
            </Link>
          </div>
        </div>
      )}
      {!isPhone && hasCalls ? <CallSearch value={search} onChange={setSearch} /> : null}
      <section className={styles.startCard} data-testid="start-card">
        <button type="button" className={styles.startButton} onClick={() => void startListening()}>
          <GreenWaveIcon className={styles.waveIcon} />
          {m.startListening}
        </button>
        <p className={styles.onCallTip}>{m.onCallTip}</p>
      </section>
      {/* Designer 19:22Z: "How to use this" scrolls at the end of the list; only the list scrolls. */}
      <div className={styles.scrollArea} data-testid="call-list">
        {!loading ? <CallList calls={filtered} searchQuery={search} now={listNow} /> : null}
        <footer className={styles.footer}>
          <Link href="/welcome" className="text-link" data-testid="how-to-use">
            {m.howToUse}
          </Link>
        </footer>
      </div>
    </div>
  );
}