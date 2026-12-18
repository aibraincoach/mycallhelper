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
      <span className={styles.callRowTitle}>{listTitle(call, t)}</span>
      {line ? <span className={styles.callRowLine}>{line}</span> : null}
      <span className={styles.callRowFooter}>
        <span className={`${styles.pill} ${pill}`} data-verdict={shown} data-testid="call-row-label">
          {shown === "stop" ? <StopGlyph /> : shown === "ok" ? <OkGlyph /> : <span aria-hidden>⚠</span>}
          {label.text}
        </span>
        <span className={styles.callRowMeta}>{formatRowMeta(call.startTime, call.length, now, t)}</span>
      </span>
    </Link>
  );
}