import type { Ref } from "react";
import styles from "./helper-email-status.module.css";

function SentCheck() {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

/**
 * Slice 52 F5: a caller that replaces the focused Email button with this line passes `ref`,
 * and the line takes programmatic focus (tabIndex -1), so focus never drops to the page.
 */
export function HelperEmailStatus({
  children,
  testId,
  ref,
  className,
  pillKeep,
}: {
  children: string;
  testId?: string;
  ref?: Ref<HTMLSpanElement>;
  /** Large-print look: the Summary passes its own colour (the emailed line is ink there). */
  className?: string;
  /** STOP: More below must stay clear of this line (issue 461). */
  pillKeep?: boolean;
}) {
  return (
    <span className={className ? `${styles.sent} ${className}` : styles.sent} data-testid={testId} data-pill-keep={pillKeep ? "" : undefined} ref={ref} tabIndex={ref ? -1 : undefined}>
      <SentCheck />
      {children}
    </span>
  );
}
