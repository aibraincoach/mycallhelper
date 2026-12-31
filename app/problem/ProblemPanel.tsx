import { useEffect, useRef, type Ref } from "react";
import { problemsCopy, type ProblemCopy } from "@/lib/listening/problems";
import type { ProblemKind } from "@/lib/listening/audio-source";
import { useT } from "@/lib/i18n/react";
import { Card } from "@/components/v5/Card";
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
  announce = 0,
  cardRef,
}: {
  /** The card's box: the pill's fade stays inside its border. */
  cardRef?: Ref<HTMLElement>;
  kind: ProblemKind;
  /**
   * Review finding F3: raised each time Try again fails (issue 190: with this problem
   * or, once its page shows, a different one). The
   * problem's own title is announced again (an alert, no new words) and focus moves
   * to the title, so the press is never met with silence. 0: never announced.
   */
  announce?: number;
}) {
  const t = useT();
  const copy = problemsCopy(t)[kind];
  const titleRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    if (announce > 0) titleRef.current?.focus();
  }, [announce]);

  return (
    <Card tone="plain" ref={cardRef as Ref<HTMLDivElement>} className={styles.card} data-testid={`problem-${kind}`}>
      <h2 className={styles.cardTitle} ref={titleRef} tabIndex={-1} data-testid="problem-title">
        {copy.title}
      </h2>
      {announce > 0 ? (
        <p key={announce} role="alert" className="visually-hidden" data-testid="problem-alert">
          {copy.title}
        </p>
      ) : null}
      <ProblemBody kind={kind} copy={copy} />
    </Card>
  );
}
