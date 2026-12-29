import type { HTMLAttributes, ReactNode } from "react";
import styles from "./parts.module.css";

type NoteRowProps = Omit<HTMLAttributes<HTMLLIElement>, "children"> & {
  time: string;
  children: ReactNode;
  newest?: boolean;
  warning?: { tone: "careful" | "stop"; label: string };
};

/** A time and note, with the warning under the note that caused it. */
export function NoteRow({ time, children, newest = false, warning, className, ...attributes }: NoteRowProps) {
  return (
    <li {...attributes} className={[styles.noteRow, className].filter(Boolean).join(" ")}
      data-v5-note="" data-v5-warning-note={warning ? warning.tone : undefined} data-newest={newest ? "true" : undefined}>
      <span className={styles.noteTime} data-testid={time ? "note-time" : undefined} aria-hidden={time ? undefined : true}>{time}</span>
      <div className={styles.noteContent}>
        <div>{children}</div>
        {warning && <span className={`${styles.noteTag} ${styles[`tag-${warning.tone}`]}`} data-testid={`note-tag-${warning.tone}`}>{warning.label}</span>}
      </div>
    </li>
  );
}
