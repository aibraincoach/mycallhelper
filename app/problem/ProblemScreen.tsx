"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";
import { PROBLEMS, isProblemKind } from "@/lib/listening/problems";

// Packet §4.8 a, b and e: the problems that stop listening from starting.
// (c and d happen while listening and are shown inside the listening screen,
// which keeps the text and the timer.) The way back is the "My calls" button
// in the top bar; there is no second back button.
export function ProblemScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("kind");
  const kind = isProblemKind(raw) ? raw : "d";
  const copy = PROBLEMS[kind];
  const [busy, setBusy] = useState(false);

  // "Try again": ask for the microphone again; if it works, go listening.
  const tryAgain = async () => {
    setBusy(true);
    try {
      const source = await openMicrophone();
      source.stop();
      router.push("/listening");
    } catch (error) {
      setBusy(false);
      const next = error instanceof AudioSourceError ? error.kind : "b";
      if (next !== kind) router.replace(`/problem?kind=${next}`);
    }
  };

  return (
    <section className="problem" data-testid={`problem-${kind}`}>
      <h1>{copy.title}</h1>
      <p>{copy.text}</p>
      {copy.tryAgain ? (
        <button type="button" className="button button-primary" onClick={() => void tryAgain()} disabled={busy}>
          Try again
        </button>
      ) : null}
    </section>
  );
}
