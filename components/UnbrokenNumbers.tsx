import type { ReactNode } from "react";
import styles from "./UnbrokenNumbers.module.css";

/** Designer ruling (issues 430, 446): a number moves to the next line whole
    when it fits on a line; it breaks only when wider than a whole line, at a
    hyphen first, then anywhere. Neighbouring numbers ride in ONE span with a
    normal space, so "+1 (416) 555-0123" moves as one and can still break when
    it is too wide. Nothing gets smaller, cut or ellipsised. */
export function unbrokenNumbers(text: string): ReactNode[] {
  const units: ReactNode[] = [];
  let run: string[] = [];
  const flush = (key: string) => {
    if (run.length) {
      units.push(
        <span key={key} className={styles.num}>
          {run.join(" ")}
        </span>,
      );
      run = [];
    }
  };
  text.split(/\s+/).forEach((tok, i) => {
    if (/\d/.test(tok)) run.push(tok);
    else {
      flush(`n${i}`);
      units.push(tok);
    }
  });
  flush("n-last");
  return units.flatMap((u, i) => (i === 0 ? [u] : [" ", u]));
}
