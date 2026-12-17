import { PROBLEMS, type ProblemCopy } from "@/lib/listening/problems";
import type { ProblemKind } from "@/lib/listening/audio-source";
import styles from "./problem.module.css";

function ProblemBody({ kind, copy }: { kind: ProblemKind; copy: ProblemCopy }) {
  if (kind === "a") {
    return (
      <p className={styles.cardText}>
        Your browser is blocking the microphone. Click the small icon to the left of the web address, choose{" "}
        <strong>Allow</strong> for Microphone, then press Try again.
      </p>
    );
  }
  return <p className={styles.cardText}>{copy.text}</p>;
}

export function ProblemPanel({
  kind,
  busy = false,
  onTryAgain,
}: {
  kind: ProblemKind;
  busy?: boolean;
  onTryAgain?: () => void;
}) {
  const copy = PROBLEMS[kind];
  const showTryAgain = copy.tryAgain && onTryAgain;

  return (
    <section className={styles.card} data-testid={`problem-${kind}`}>
      <h2 className={styles.cardTitle}>{copy.title}</h2>
      <ProblemBody kind={kind} copy={copy} />
      <div className={styles.cardSpacer} aria-hidden />
      <div className={styles.actions}>
        {showTryAgain ? (
          <button type="button" className={styles.tryAgain} onClick={onTryAgain} disabled={busy}>
            Try again
          </button>
        ) : null}
      </div>
    </section>
  );
}