import type { ReactNode } from "react";
import styles from "./UnbrokenNumbers.module.css";

/** Designer ruling (issues 430, 446): a number moves to the next line whole
    when it fits on a line; it breaks only when wider than a whole line, at a
    hyphen first, then anywhere. A run is consecutive tokens matching NUMISH,
    wrapped only if at least one has a digit, so "100 $", "10 %" and "$ 100"
    stay in the number's span. Nothing gets smaller, cut or ellipsised. */
const NUMISH = /[0-9$€£¥%]/;

export function unbrokenNumbers(text: string): ReactNode[] {
  const units: ReactNode[] = [];
  let run: string[] = [];
  const flush = (key: string) => {
    if (run.length) {
      const joined = run.join(" ");
      units.push(
        /\d/.test(joined) ? (
          <span key={key} className={styles.num}>
            {joined}
          </span>
        ) : (
          joined
        ),
      );
      run = [];
    }
  };
  // Keep "$ US" together, including a following stop. Other no-break spaces
  // split as on main, so "60 %" and "2 210" keep the same HTML and lines.
  const dollarUsTok = /^\$\u00a0US[.,;:!?]?$/;
  const tokens: string[] = [];
  for (const tok of text.split(/[^\S\u00a0]+/)) {
    if (dollarUsTok.test(tok)) tokens.push(tok);
    else tokens.push(...tok.split("\u00a0"));
  }
  tokens.forEach((tok, i) => {
    // "$ US" stays one word, and may sit on the next line after the figure.
    const dollarUs = dollarUsTok.test(tok);
    if (NUMISH.test(tok) && !dollarUs) run.push(tok);
    else {
      flush(`n${i}`);
      units.push(tok);
    }
  });
  flush("n-last");
  return units.flatMap((u, i) => (i === 0 ? [u] : [" ", u]));
}
