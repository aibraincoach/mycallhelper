"use client";

import styles from "@/app/my-calls/my-calls.module.css";
import { useT } from "@/lib/i18n/react";

type Props = {
  value: string;
  onChange: (value: string) => void;
};

export function CallSearch({ value, onChange }: Props) {
  const m = useT().myCalls;
  return (
    <div className={styles.callSearch} data-testid="call-search">
      <label htmlFor="call-search-input">{m.searchLabel}</label>
      {/* Large-print look (SPEC item 6): the hint sits above the box, not as a placeholder. */}
      <p id="call-search-hint" className={styles.callSearchHint} data-testid="call-search-hint">
        {m.searchHint}
      </p>
      <div className={styles.callSearchRow}>
        <input
          id="call-search-input"
          type="search"
          value={value}
          aria-describedby="call-search-hint"
          onChange={(e) => onChange(e.target.value)}
          data-testid="call-search-input"
        />
        {value.trim() ? (
          <button type="button" className={`text-button ${styles.callSearchClear}`} onClick={() => onChange("")} data-testid="call-search-clear">
            {m.searchClear}
          </button>
        ) : null}
      </div>
    </div>
  );
}
