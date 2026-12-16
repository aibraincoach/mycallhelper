"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AudioSourceError, openMicrophone } from "@/lib/listening/audio-source";
import { isProblemKind } from "@/lib/listening/problems";
import { ProblemPanel } from "./ProblemPanel";
import styles from "./problem.module.css";

// Packet §4.8 a, b and e: the problems that stop listening from starting.
// (c and d happen while listening and are shown inside the listening screen,
// which keeps the text and the timer.) The way back is the "My calls" button
// in the top bar; there is no second back button.
export function ProblemScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("kind");
  const kind = isProblemKind(raw) ? raw : "d";
  const [busy, setBusy] = useState(false);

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
    <div className={styles.page} data-testid="problem-page">
      <h1 className={styles.pageTitle}>When something goes wrong</h1>
      <ProblemPanel kind={kind} busy={busy} onTryAgain={() => void tryAgain()} />
    </div>
  );
}