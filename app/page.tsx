"use client";

import { useEffect, useState } from "react";
import { getHelper, type HelperRecord } from "@/lib/db";

// Placeholder My calls screen: the top bar (from the root layout), the heading
// and the stored helper line. The real call list is a later slice.
export default function MyCallsPage() {
  // undefined = still reading storage. Rendering "No helper set up." before the
  // read finishes would flash a false answer at people who do have a helper.
  const [helper, setHelper] = useState<HelperRecord | null | undefined>(undefined);

  useEffect(() => {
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
  }, []);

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
        {loading ? "" : helper ? `Your helper: ${helper.name} (${helper.email})` : "No helper set up."}
      </p>
    </>
  );
}
