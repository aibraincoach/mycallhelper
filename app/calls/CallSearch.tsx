"use client";

import styles from "@/app/my-calls/my-calls.module.css";

type Props = {
  value: string;
  onChange: (value: string) => void;
};

export function CallSearch({ value, onChange }: Props) {
  return (
    <div className={styles.callSearch} data-testid="call-search">
      <label htmlFor="call-search-input">Find a call</label>
      {/* Large-print look (SPEC item 6): the hint sits above the box, not as a placeholder. */}
      <p id="call-search-hint" className={styles.callSearchHint} data-testid="call-search-hint">
        Type a word, like doctor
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
            Clear
          </button>
        ) : null}
      </div>
    </div>
  );
}