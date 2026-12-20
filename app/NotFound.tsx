"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/react";
import styles from "./not-found.module.css";

/** Granola 404: a centred column with the serif title and the black pill back to My calls. */
export function NotFound() {
  const t = useT();
  return (
    <div className={styles.wrap} data-testid="not-found">
      <h1 className={styles.title}>{t.notFound.title}</h1>
      <Link href="/" className={styles.button}>
        {t.callNotFound.goToMyCalls}
      </Link>
    </div>
  );
}
