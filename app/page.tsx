"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CallList } from "@/app/calls/CallList";
import { CallSearch } from "@/app/calls/CallSearch";
import { searchCalls } from "@/lib/calls/search";
import { getAllCalls, getHelper, type CallRecord, type HelperRecord } from "@/lib/db";
import { isFirstVisitDone } from "@/lib/firstVisit";
import { canListen, fixtureName, microphonePermission } from "@/lib/listening/audio-source";

// My calls home (packet §4.2): start card, helper line, search, grouped call list.
export default function MyCallsPage() {
  const router = useRouter();
  // "checking" = still reading the first-visit flag. Render nothing until then, so
  // a first-time visitor never sees My calls flash before Welcome.
  const [gate, setGate] = useState<"checking" | "welcome" | "home">("checking");
  // undefined = still reading storage. Rendering "No helper set up." before the
  // read finishes would flash a false answer at people who do have a helper.
  const [helper, setHelper] = useState<HelperRecord | null | undefined>(undefined);
  const [calls, setCalls] = useState<CallRecord[] | undefined>(undefined);
  const [search, setSearch] = useState("");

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
    Promise.all([getHelper(), getAllCalls()])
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

  // Packet §4.2: "Start listening" goes to §4.3 if the microphone isn't
  // allowed yet, otherwise straight to listening. A browser that can't listen
  // goes to §4.8 e.
  const startListening = async () => {
    // Development only; the whole branch is removed from the production bundle.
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
    router.push(permission === "granted" ? "/listening" : "/allow-microphone");
  };

  if (gate !== "home") return null;

  const loading = helper === undefined || calls === undefined;
  const filtered = calls ? searchCalls(calls, search) : [];

  return (
    <>
      <h1>My calls</h1>
      <section className="start-card" data-testid="start-card" aria-labelledby="start-card-heading">
        <h2 id="start-card-heading">On a phone call?</h2>
        <p>Turn on your phone&apos;s speaker, put it next to this screen, then press Start listening.</p>
        <button type="button" className="button button-primary" onClick={() => void startListening()}>
          Start listening
        </button>
      </section>
      <p
        className="helper-line"
        data-testid="helper-line"
        aria-busy={loading}
        data-loading={loading ? "true" : "false"}
      >
        {loading ? null : helper ? (
          <>
            {`Your helper: ${helper.name} (${helper.email})`}{" "}
            <Link href="/welcome?mode=edit" className="text-link" data-testid="helper-change">
              Change
            </Link>
          </>
        ) : (
          <>
            No helper set up.{" "}
            <Link href="/welcome?mode=edit" className="text-link" data-testid="helper-add">
              Add a helper
            </Link>
          </>
        )}
      </p>
      <CallSearch value={search} onChange={setSearch} />
      {!loading ? <CallList calls={filtered} searchQuery={search} /> : null}
      <footer className="page-footer">
        <Link href="/welcome?mode=edit" className="text-link" data-testid="how-to-use">
          How to use this
        </Link>
      </footer>
    </>
  );
}
