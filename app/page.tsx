"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getHelper, type HelperRecord } from "@/lib/db";
import { isFirstVisitDone } from "@/lib/firstVisit";
import { canListen, fixtureName, microphonePermission } from "@/lib/listening/audio-source";

/** Prefer breaks at @ and dots so long emails do not split mid-label at 200% text. */
function helperEmailBreaks(email: string): ReactNode {
  const at = email.indexOf("@");
  if (at === -1) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const domainParts = domain.split(".");
  if (domainParts.length === 1) {
    return (
      <>
        {local}@<wbr />
        {domain}
      </>
    );
  }
  return (
    <>
      {local}@<wbr />
      {domainParts.map((part, index) => (
        <span key={`${part}-${index}`}>
          {index > 0 ? (
            <>
              .<wbr />
            </>
          ) : null}
          {part}
        </span>
      ))}
    </>
  );
}

// My calls placeholder: the heading, the stored helper line with its link, and
// the "How to use this" footer link. The real call list is a later slice.
export default function MyCallsPage() {
  const router = useRouter();
  // "checking" = still reading the first-visit flag. Render nothing until then, so
  // a first-time visitor never sees My calls flash before Welcome.
  const [gate, setGate] = useState<"checking" | "welcome" | "home">("checking");
  // undefined = still reading storage. Rendering "No helper set up." before the
  // read finishes would flash a false answer at people who do have a helper.
  const [helper, setHelper] = useState<HelperRecord | null | undefined>(undefined);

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
    getHelper()
      .then((record) => {
        if (!cancelled) setHelper(record ?? null);
      })
      .catch(() => {
        if (!cancelled) setHelper(null);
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

  const loading = helper === undefined;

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
          <span className="helper-line-inner">
            <span>
              Your helper: {helper.name} ({helperEmailBreaks(helper.email)})
            </span>{" "}
            <Link href="/welcome?mode=edit" className="text-link" data-testid="helper-change">
              Change
            </Link>
          </span>
        ) : (
          <>
            No helper set up.{" "}
            <Link href="/welcome?mode=edit" className="text-link" data-testid="helper-add">
              Add a helper
            </Link>
          </>
        )}
      </p>
      <footer className="page-footer">
        <Link href="/welcome?mode=edit" className="text-link" data-testid="how-to-use">
          How to use this
        </Link>
      </footer>
    </>
  );
}
