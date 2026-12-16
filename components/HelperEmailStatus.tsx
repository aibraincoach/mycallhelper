import styles from "./helper-email-status.module.css";

function SentCheck() {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

export function HelperEmailStatus({ children, testId }: { children: string; testId?: string }) {
  return (
    <span className={styles.sent} data-testid={testId}>
      <SentCheck />
      {children}
    </span>
  );
}