"use client";

import Link from "next/link";
import type { CallRecord } from "@/lib/db";
import { localeOf } from "@/lib/i18n";
import { formatRowMeta } from "@/lib/calls/format-row";
import { verdictLabel } from "@/lib/calls/label";
import { listTitle } from "@/lib/calls/list-line";
import { shownVerdict } from "@/lib/summary/display";
import { OkGlyph, StopGlyph } from "@/app/my-calls/icons";
import styles from "@/app/my-calls/my-calls.module.css";
import { useT } from "@/lib/i18n/react";

const PILL: Record<string, string> = {
  "verdict-ok": styles.pillOk,
  "verdict-careful": styles.pillCareful,
  "verdict-stop": styles.pillStop,
};

export function CallRow({ call, now, showDay = true }: { call: CallRecord & { about?: string[] }; now?: Date; showDay?: boolean }) {
  // #85: a call dismissed as a false alarm is listed as Be careful.
  const t = useT();
  const shown = shownVerdict(call);
  const label = verdictLabel(shown, t);
  const pill = PILL[label.className] ?? styles.pillOk;
  const date = new Date(call.startTime);
  const month = date.toLocaleDateString(localeOf(t) || "en-US", { month: "short" }).replace(".", "").toUpperCase();
  const day = date.getDate();
  return (
    <Link href={`/call?id=${encodeURIComponent(call.id)}`} className={styles.callRow} data-testid="call-row">
      <span className={styles.dateTile} aria-hidden="true">
        <span className={styles.dateMonth}>{month}</span>
        <span className={styles.dateDay}>{day}</span>
      </span>
      <span className={styles.callRowBody}>
        <span className={styles.callRowTitle}>{listTitle(call, t)}</span>
        <span className={styles.callRowMeta}>{formatRowMeta(call.startTime, call.length, now, t, !showDay)}</span>
        <span className={`${styles.pill} ${pill}`} data-verdict={shown} data-testid="call-row-label">
          {shown === "stop" ? <StopGlyph /> : shown === "ok" ? <OkGlyph /> : <span aria-hidden>⚠</span>}
          {label.text}
        </span>
      </span>
    </Link>
  );
}
