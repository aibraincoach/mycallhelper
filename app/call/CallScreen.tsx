"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { getCall, type CallRecord } from "@/lib/db";

// The placeholder summary step (PM decision D3): after "Stop listening", the
// saved call's word-for-word text under the packet's own heading "Everything
// that was said", with "My calls" in the top bar. Packet strings only. The real
// summary (§4.7) is #22.
export function CallScreen() {
  const params = useSearchParams();
  const id = params.get("id");
  const [call, setCall] = useState<CallRecord | null | undefined>(undefined);

  useEffect(() => {
    if (!id) {
      setCall(null);
      return;
    }
    getCall(id)
      .then((record) => setCall(record ?? null))
      .catch(() => setCall(null));
  }, [id]);

  if (call === undefined) return null;
  return (
    <>
      <h1>Everything that was said</h1>
      <p className="full-text" data-testid="saved-full-text">
        {call?.fullText ?? ""}
      </p>
    </>
  );
}
