"use client";

import type { CallRecord } from "@/lib/db";
import { groupCallsByDay } from "@/lib/calls/group-by-day";
import { CallRow } from "./CallRow";

type Props = {
  calls: CallRecord[];
  searchQuery: string;
  now?: Date;
};

export function CallList({ calls, searchQuery, now }: Props) {
  if (!calls.length) {
    if (searchQuery.trim()) {
      return (
        <p className="call-list-empty" data-testid="call-search-no-results">
          {`No calls match "${searchQuery.trim()}".`}
        </p>
      );
    }
    return (
      <p className="call-list-empty" data-testid="call-list-empty">
        No calls yet. When you use Start listening, your calls will show up here.
      </p>
    );
  }

  const groups = groupCallsByDay(calls, now);
  return (
    <div className="call-list" data-testid="call-list">
      {groups.map((group) => (
        <section key={group.heading} className="call-day-group" data-testid="call-day-group">
          <h2 className="call-day-heading">{group.heading}</h2>
          <ul className="call-day-rows">
            {group.calls.map((call) => (
              <li key={call.id}>
                <CallRow call={call} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}