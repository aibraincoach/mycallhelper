import type { ReactNode } from "react";

/** Designer ruling (issues 430, 446): numbers never break inside. Words with a
    digit ride in a nowrap span; two numeric-ish words in a row join with a
    no-break space, so "1-888-495-8501" can never split at a hyphen. Words
    around them wrap as usual. */
const NUMISH = /[0-9$€£¥%]/;

export function unbrokenNumbers(text: string): ReactNode[] {
  const tokens = text.split(/\s+/);
  const out: ReactNode[] = [];
  tokens.forEach((tok, i) => {
    if (i > 0) out.push(NUMISH.test(tokens[i - 1]) && NUMISH.test(tok) ? " " : " ");
    out.push(/\d/.test(tok) ? <span key={i} style={{ whiteSpace: "nowrap" }}>{tok}</span> : tok);
  });
  return out;
}
