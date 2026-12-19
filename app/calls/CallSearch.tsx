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
        <div className={styles.searchBox}>
          {/* Warm boards (issue 240): the magnifier sits inside the search box. */}
          <svg className={styles.searchIcon} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
            <circle cx="9" cy="9" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M13 13l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
          id="call-search-input"
          type="search"
          value={value}
          aria-describedby="call-search-hint"
          onChange={(e) => onChange(e.target.value)}
            data-testid="call-search-input"
          />
        </div>
        {value.trim() ? (
          <button type="button" className={`text-button ${styles.callSearchClear}`} onClick={() => onChange("")} data-testid="call-search-clear">
            {m.searchClear}
          </button>
        ) : null}
      </div>
    </div>
  );
}
