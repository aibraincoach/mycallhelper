"use client";

import Link from "next/link";
import type { CallRecord } from "@/lib/db";
import { formatRowMeta } from "@/lib/calls/format-row";
import { verdictLabel } from "@/lib/calls/label";
import { listLine, listTitle } from "@/lib/calls/list-line";

export function CallRow({ call }: { call: CallRecord & { about?: string[] } }) {
  const label = verdictLabel(call.verdict);
  const line = listLine(call);
  return (
    <Link href={`/call?id=${encodeURIComponent(call.id)}`} className="call-row" data-testid="call-row">
      <span className="call-row-title">{listTitle(call)}</span>
      {line ? <span className="call-row-line">{line}</span> : null}
      <span className={`call-row-label ${label.className}`} data-verdict={call.verdict} data-testid="call-row-label">
        <span className="call-row-label-icon" aria-hidden>
          {label.icon}
        </span>
        {label.text}
      </span>
      <span className="call-row-meta">{formatRowMeta(call.startTime, call.length)}</span>
    </Link>
  );
}