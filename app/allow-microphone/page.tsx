"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";

// Packet §4.3: "Allow the microphone" (first time, or if permission was reset).
// "Continue" calls getUserMedia({audio:true}): allowed -> listening (§4.4),
// refused -> §4.8 a.

function PermissionDrawing() {
  // A generic drawing of a browser permission pop-up with Allow highlighted —
  // not a screenshot of any particular browser.
  return (
    <svg className="allow-drawing" viewBox="0 0 320 200" role="img" aria-label="A drawing of a browser asking to use the microphone, with Allow highlighted">
      <rect x="4" y="4" width="312" height="192" rx="12" fill="none" stroke="currentColor" strokeWidth="4" />
      <line x1="4" y1="36" x2="316" y2="36" stroke="currentColor" strokeWidth="3" />
      <circle cx="24" cy="20" r="5" fill="currentColor" />
      <circle cx="42" cy="20" r="5" fill="currentColor" />
      <rect x="64" y="12" width="236" height="16" rx="8" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="40" y="56" width="240" height="120" rx="10" fill="#ffffff" stroke="currentColor" strokeWidth="3" />
      <rect x="60" y="76" width="12" height="20" rx="6" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M56 90 q10 14 20 0 M66 104 v8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <rect x="86" y="80" width="170" height="10" rx="5" fill="currentColor" opacity="0.4" />
      <rect x="86" y="98" width="120" height="10" rx="5" fill="currentColor" opacity="0.4" />
      <rect x="70" y="130" width="84" height="32" rx="8" fill="none" stroke="currentColor" strokeWidth="2" />
      <text x="112" y="151" textAnchor="middle" fontSize="15" fontFamily="system-ui, sans-serif" fill="currentColor">Block</text>
      <rect x="166" y="126" width="94" height="40" rx="10" fill="currentColor" />
      <text x="213" y="151" textAnchor="middle" fontSize="16" fontWeight="700" fontFamily="system-ui, sans-serif" fill="#ffffff">Allow</text>
      <rect x="158" y="118" width="110" height="56" rx="14" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="7 5" />
    </svg>
  );
}

export default function AllowMicrophonePage() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const onContinue = async () => {
    setBusy(true);
    try {
      const source = await openMicrophone();
      // Permission is granted now; the listening screen opens its own stream.
      source.stop();
      router.push("/listening");
    } catch (error) {
      const kind = error instanceof AudioSourceError ? error.kind : "b";
      router.push(`/problem?kind=${kind}`);
    }
  };

  return (
    <>
      <h1>One more step</h1>
      <p>When you press Continue, your browser will ask if this page can use the microphone. Press Allow.</p>
      <PermissionDrawing />
      <button
        type="button"
        className="button button-primary"
        data-testid="allow-continue"
        onClick={() => void onContinue()}
        disabled={busy}
      >
        Continue
      </button>
    </>
  );
}
