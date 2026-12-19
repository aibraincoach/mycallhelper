"use client";

import Link from "next/link";
import type { CallRecord } from "@/lib/db";
import { formatRowMeta } from "@/lib/calls/format-row";
import { verdictLabel } from "@/lib/calls/label";
import { listLine, listTitle } from "@/lib/calls/list-line";
import { shownVerdict } from "@/lib/summary/display";
import { OkGlyph, StopGlyph } from "@/app/my-calls/icons";
import styles from "@/app/my-calls/my-calls.module.css";
import { useT } from "@/lib/i18n/react";

const PILL: Record<string, string> = {
  "verdict-ok": styles.pillOk,
  "verdict-careful": styles.pillCareful,
  "verdict-stop": styles.pillStop,
};

export function CallRow({ call, now }: { call: CallRecord & { about?: string[] }; now?: Date }) {
  // #85: a call dismissed as a false alarm is listed as Be careful.
  const t = useT();
  const shown = shownVerdict(call);
  const label = verdictLabel(shown, t);
  const line = listLine(call);
  const pill = PILL[label.className] ?? styles.pillOk;
  return (
    <Link href={`/call?id=${encodeURIComponent(call.id)}`} className={styles.callRow} data-testid="call-row">
      <span className={styles.callRowBody}>
        <span className={styles.callRowTitle}>{listTitle(call, t)}</span>
        <span className={styles.callRowMeta}>{formatRowMeta(call.startTime, call.length, now, t)}</span>
        {line ? <span className={styles.callRowLine}>{line}</span> : null}
        <span className={styles.callRowFooter}>
          <span className={`${styles.pill} ${pill}`} data-verdict={shown} data-testid="call-row-label">
            {shown === "stop" ? <StopGlyph /> : shown === "ok" ? <OkGlyph /> : <span aria-hidden>⚠</span>}
            {label.text}
          </span>
        </span>
      </span>
      {/* Warm boards (issue 240): a chevron on the right of each call row. */}
      <svg className={styles.callRowChevron} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
        <path d="M7.5 4.5l5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}