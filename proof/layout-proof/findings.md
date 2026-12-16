# Wave A layout findings

## Fixed in this PR

| Cell | Issue | Mitigation |
| --- | --- | --- |
| `my-calls-360x780-200-normal` | Helper email `sarah@example.com` wrapped mid-label (`exam\|ple`) at 200% on phone | `helper-line-inner` flex wrap + `@` / `.` `<wbr>` break points in `app/page.tsx` |

Screenshot captured before fix: rerun matrix — see `failures/` if any new cells fail.

| `summary-*` (e.g. 1180×820 100%) | Summary tab buttons and todo rows under 44px touch targets | `min-height` / padding on `.call-tabs .tab` and `.todo-list label` in `globals.css` |