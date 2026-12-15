"use client";

import { useEffect, useState } from "react";
import { getHelper, type HelperRecord } from "@/lib/db";

// Placeholder My calls screen: the top bar (from the root layout), the heading
// and the stored helper line. The real call list is a later slice.
export default function MyCallsPage() {
  const [helper, setHelper] = useState<HelperRecord | null>(null);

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

  return (
    <>
      <h1>My calls</h1>
      <p className="helper-line" data-testid="helper-line">
        {helper ? `Your helper: ${helper.name} (${helper.email})` : "No helper set up."}
      </p>
    </>
  );
}
