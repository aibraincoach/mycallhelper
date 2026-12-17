"use client";

import { PROBLEMS } from "@/lib/listening/problems";

// Slice 41 step 2d (issue 149): a problem (c or d) during Be careful or STOP. The
// warning keeps its card (the PR 138 designer ruling), so the problem shows as a strip
// under the top bar: the existing title only, and Try again. The region is always in
// the page so that the polite announcement is reliable; it sits outside the advice's
// live region, so the warning itself is not announced again.
export function ProblemStrip({ kind, onTryAgain }: { kind: "c" | "d" | null; onTryAgain: () => void }) {
  return (
    <div className="problem-strip-region" role="status">
      {kind ? (
        <div className="problem-strip" role="group" aria-label={PROBLEMS[kind].title} data-testid={`problem-${kind}`} data-variant="strip">
          <h2 className="problem-strip-title">
            <svg className="problem-strip-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
              <circle cx="12" cy="12" r="9.5" />
              <path d="M12 7v6" strokeLinecap="round" />
              <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
            </svg>
            <span className="problem-strip-words">{PROBLEMS[kind].title}</span>
          </h2>
          <button type="button" className="problem-strip-try-again" onClick={onTryAgain}>
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );
}
