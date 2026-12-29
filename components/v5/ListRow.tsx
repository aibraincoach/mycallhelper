import Link from "next/link";
import type { HTMLAttributes, ReactNode } from "react";
import styles from "./parts.module.css";

export type ListRowStatus = "ok" | "careful" | "stop" | "not-checked";
type ListRowProps = Omit<HTMLAttributes<HTMLLIElement>, "children" | "title"> & {
  href: string;
  title: ReactNode;
  meta: string;
  status: { tone: ListRowStatus; label: string; verdict?: string };
  linkTestId?: string;
  statusTestId?: string;
};

/** One saved-call list item. The whole row is a link. */
export function ListRow({ href, title, meta, status, className, linkTestId, statusTestId, ...attributes }: ListRowProps) {
  return (
    <li {...attributes} className={[styles.listRow, className].filter(Boolean).join(" ")}>
      <Link href={href} className={styles.listLink} data-v5-list-row="" data-testid={linkTestId}>
        <div className={styles.listMain}>
          <span className={styles.listTitle} data-v5-heading="">{title}</span>
          <span className={styles.listMeta}>{meta}</span>
        </div>
        <span className={`${styles.listStatus} ${styles[`status-${status.tone}`]}`} data-testid={statusTestId} data-verdict={status.verdict}>
          {status.tone !== "not-checked" && <span className={styles.statusDot} aria-hidden="true" />}
          {status.label}
        </span>
        <span aria-hidden="true" className={styles.chevron}>›</span>
      </Link>
    </li>
  );
}
