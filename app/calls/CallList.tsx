"use client";

import Link from "next/link";
import type { CallRecord } from "@/lib/db";
import { groupCallsByDay } from "@/lib/calls/group-by-day";
import { CallRow } from "./CallRow";
import styles from "@/app/my-calls/my-calls.module.css";
import { primeDemoAudio } from "@/lib/listening/demo-audio";

type Props = {
  calls: CallRecord[];
  searchQuery: string;
  now?: Date;
};

export function CallList({ calls, searchQuery, now }: Props) {
  if (!calls.length) {
    if (searchQuery.trim()) {
      return (
        <p className={styles.callListEmpty} data-testid="call-search-no-results">
          {`No calls match "${searchQuery.trim()}".`}
        </p>
      );
    }
    return (
      <hgroup className={styles.callListEmpty} data-testid="call-list-empty">
        <p>No calls yet. When you use Start listening, your calls will show up here.</p>
        <p>
          {/* #80: create the sample's audio inside the press (needed on Safari). */}
          <Link href="/demo" className="text-link" data-testid="try-sample-call" onClick={() => primeDemoAudio()}>
            Try a sample call
          </Link>
        </p>
      </hgroup>
    );
  }

  const groups = groupCallsByDay(calls, now);
  // #84: hide the day heading only when every call is from Today or from Yesterday
  // (the rows already say so); otherwise nothing on screen would say which day.
  const showDayHeadings = groups.length > 1 || !["Today", "Yesterday"].includes(groups[0]?.heading ?? "");
  return (
    <div className={styles.callList} data-testid="call-list">
      {groups.map((group) => (
        <section key={group.heading} className={styles.callDayGroup} data-testid="call-day-group">
          {showDayHeadings ? <h3 className={styles.callDayHeading}>{group.heading}</h3> : null}
          <ul className={styles.callDayRows}>
            {group.calls.map((call) => (
              <li key={call.id}>
                <CallRow call={call} now={now} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}