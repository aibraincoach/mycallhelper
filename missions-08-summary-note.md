Slice 08 wave A — builder handoff note (main-lead@mycallhelper-builder2).

Worktree: `/home/ubuntu/Projects/mycallhelper-worktrees/summary-08`
Branch: `feat/08-summary`

Delivered:
- `POST /mycallhelper/api/summary` via `lib/server/scam-check/summary-route.ts` (same-origin, 20k cap, structured log, Astra via `runSummary`)
- `lib/summary/client.ts`, `lib/summary/merge-verdict.ts`, `lib/summary/display.ts`
- `lib/listening/end-call.ts` + `finish-call.ts` (shared stop hook for 07C)
- DB: `about`, `hungUp`, `summaryFailed`, `applySummary`, `markSummaryFailed`, `setTodoChecked`
- Call screen: writing spinner, §4.7 functional summary, failure copy, Summary / Everything tabs

Tests: `19-summary-logic`, `20-finish-call`, `22-call-summary`; updated `17d` stop flow. Focused suite 7/7 pass; `npm run build` clean.

Pending for proof folder / measure hold-out (PM reviewer):
- Paid hold-out `EVAL_SUMMARY=1` on 3 slice-05 fixtures
- Before/after screenshots (placeholder vs summary) in PR body

Coordination: `pipeline-builder` on 07C should import `endCall` from `lib/listening/end-call.ts`; rebase whichever merges second.