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
      {/* Warm boards (issue 236, designer ruling): the brown "Your person" row at the top of My calls. */}
      <p
        className={styles.personRow}
        data-testid="helper-line"
        aria-busy={loading}
        data-loading={loading ? "true" : "false"}
      >
        {loading ? null : helper ? (
          <>
            <span className={styles.personLabel}>{m.yourPerson}</span> <strong>{helper.name}</strong>{" "}
            <Link href="/welcome?mode=edit" className="text-link" data-testid="helper-change">
              {m.change}
            </Link>
          </>
        ) : (
          <Link href="/welcome?mode=edit" className="text-link" data-testid="helper-add">
            {m.addPerson}
          </Link>
        )}
      </p>
      <section className={styles.startCard} data-testid="start-card">
        <button type="button" className={styles.startButton} onClick={() => void startListening()}>
          <GreenWaveIcon className={styles.waveIcon} />
          {m.startListening}
        </button>
        <p className={styles.onCallTip}>{m.onCallTip}</p>
      </section>
      <CallSearch value={search} onChange={setSearch} />
      <h1 className={styles.sectionTitle}>{m.title}</h1>
      {!loading ? <CallList calls={filtered} searchQuery={search} now={listNow} /> : null}
      <footer className={styles.footer}>
        <Link href="/welcome?mode=edit" className="text-link" data-testid="how-to-use">
          {m.howToUse}
        </Link>
      </footer>
    </div>
  );
}