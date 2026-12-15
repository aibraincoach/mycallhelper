"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getHelper, type HelperRecord } from "@/lib/db";
import { isFirstVisitDone } from "@/lib/firstVisit";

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

  if (gate !== "home") return null;

  const loading = helper === undefined;

  return (
    <>
      <h1>My calls</h1>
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
      <footer className="page-footer">
        <Link href="/welcome?mode=edit" className="text-link" data-testid="how-to-use">
          How to use this
        </Link>
      </footer>
    </>
  );
}
