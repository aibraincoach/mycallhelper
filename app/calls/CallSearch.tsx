"use client";

import { useLayoutEffect, useRef, useState } from "react";
import styles from "@/app/my-calls/my-calls.module.css";
import { useT } from "@/lib/i18n/react";

type Props = {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
};

export function CallSearch({ value, onChange, onClose }: Props) {
  const m = useT().myCalls;
  const row = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const clear = useRef<HTMLSpanElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [stacked, setStacked] = useState(false);
  const empty = !value.trim();

  useLayoutEffect(() => {
    const fieldRow = row.current!;
    const buttons = actions.current!;
    const clearSlot = clear.current!;
    const closeButton = close.current!;
    const update = () => {
      const actionGap = parseFloat(getComputedStyle(buttons).columnGap);
      const fieldGap = actionGap / 2;
      const available = fieldRow.getBoundingClientRect().width - clearSlot.getBoundingClientRect().width
        - closeButton.getBoundingClientRect().width - actionGap - fieldGap;
      setStacked(available < 200);
    };
    const observer = new ResizeObserver(update);
    for (const el of [fieldRow, clearSlot, closeButton]) observer.observe(el);
    update();
    return () => observer.disconnect();
  }, []);
  return (
    <div className={styles.callSearch} data-testid="call-search">
      <div className={styles.callSearchRow} ref={row} data-stacked={stacked} data-empty={empty}>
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
            aria-label={m.searchLabel}
            onChange={(e) => onChange(e.target.value)}
            data-testid="call-search-input"
          />
        </div>
        <div className={styles.searchActions} ref={actions}>
          <span className={styles.searchClearSlot} ref={clear} aria-hidden={empty || undefined}>
            {empty ? <span className={`text-button ${styles.callSearchClear}`}>{m.searchClear}</span> : (
              <button type="button" className={`text-button ${styles.callSearchClear}`} onClick={() => onChange("")} data-testid="call-search-clear">
                {m.searchClear}
              </button>
            )}
          </span>
          <button type="button" className={styles.textLink} ref={close} onClick={onClose}>{m.v5.close}</button>
        </div>
      </div>
    </div>
  );
}
