import Link from "next/link";
import problemStyles from "@/app/problem/problem.module.css";
import styles from "./call-summary.module.css";

/** Issue 93: a call link opened on a device that doesn't have the call (or with no id). */
export function CallNotFound() {
  return (
    <div className={styles.notFound} data-testid="call-not-found">
      <h1 className={problemStyles.pageTitle}>I can&apos;t find this call</h1>
      <p className={styles.notFoundText}>Calls are saved only on the device that heard them.</p>
      <Link href="/" className={`button button-primary ${styles.notFoundButton}`}>
        Go to My calls
      </Link>
    </div>
  );
}
