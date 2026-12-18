import Link from "next/link";
import problemStyles from "@/app/problem/problem.module.css";
import { useT } from "@/lib/i18n/react";
import styles from "./call-summary.module.css";

/** Issue 93: a call link opened on a device that doesn't have the call (or with no id). */
export function CallNotFound() {
  const c = useT().callNotFound;
  return (
    <div className={styles.notFound} data-testid="call-not-found">
      <h1 className={problemStyles.pageTitle}>{c.title}</h1>
      <p className={styles.notFoundText}>{c.text}</p>
      <Link href="/" className={`button button-primary ${styles.notFoundButton}`}>
        {c.goToMyCalls}
      </Link>
    </div>
  );
}
