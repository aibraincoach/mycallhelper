import Link from "next/link";
import { useT } from "@/lib/i18n/react";
import styles from "../not-found.module.css";

/** Issue 93: a call link opened on a device that doesn't have the call (or with no id). */
export function CallNotFound() {
  const c = useT().callNotFound;
  return (
    <div className={styles.wrap} data-testid="call-not-found">
      <h1 className={styles.title}>{c.title}</h1>
      <p className={styles.text}>{c.text}</p>
      <Link href="/my-calls" className={styles.button}>
        {c.goToMyCalls}
      </Link>
    </div>
  );
}
