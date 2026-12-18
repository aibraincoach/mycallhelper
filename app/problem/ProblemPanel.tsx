import { problemsCopy, type ProblemCopy } from "@/lib/listening/problems";
import type { ProblemKind } from "@/lib/listening/audio-source";
import { useT } from "@/lib/i18n/react";
import styles from "./problem.module.css";

function ProblemBody({ kind, copy }: { kind: ProblemKind; copy: ProblemCopy }) {
  const rich = useT().problems.a.rich;
  if (kind === "a") {
    return (
      <p className={styles.cardText}>
        {rich.before}
        <strong>{rich.bold}</strong>
        {rich.after}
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
  const t = useT();
  const copy = problemsCopy(t)[kind];
  const showTryAgain = copy.tryAgain && onTryAgain;

  return (
    <section className={styles.card} data-testid={`problem-${kind}`}>
      <h2 className={styles.cardTitle}>{copy.title}</h2>
      <ProblemBody kind={kind} copy={copy} />
      <div className={styles.cardSpacer} aria-hidden />
      <div className={styles.actions}>
        {showTryAgain ? (
          <button type="button" className={styles.tryAgain} onClick={onTryAgain} disabled={busy}>
            {t.problems.tryAgain}
          </button>
        ) : null}
      </div>
    </section>
  );
}