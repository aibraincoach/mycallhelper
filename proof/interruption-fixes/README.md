# Slice 42: interruption fixes (issues 146, 147, 148)

Before: slice 40D, `proof/interruptions/` (REPORT.md and its captures). After: this folder, from
`tests/60-interruptions.spec.ts` with the fixes (the same cases, no expected failures left).

| Case | Issue | Before (40D) | After (slice 42) | Capture |
|---|---|---|---|---|
| N3 a check hangs 30 s | 147 | STOP **29.6 s** after the line, nothing shown meanwhile | STOP **3.8 s** after the line (a newer check supersedes the hung one) | `n3-after-hang-after.png`, `n3-after.json` |
| N8 back 3 days later | 148 | the old call resumes as live, timer 4320:01 | a fresh call (timer 00:01); the old call stays on My calls | `n8-three-days-later-after.png`, `n8-after.json` |
| N9 tab closed at Be careful | 146 | My calls and the call page: "No warning signs" | "Be careful" on both | `n9-my-calls-after.png`, `n9-the-call-after.png`, `n9-after.json` |

`tests/61-interruption-fixes.spec.ts` covers the rest:

- **147:** supersede after 4 s, at most 2 in flight. The late reply raises the level but never replaces the notes. A stale reply that arrives after "This is a false alarm" does not raise the level again. Abort at 25 s shows d, and the next success clears it. Fast replies send no extra checks.
- **148:** active 1 minute ago (44-minute call) resumes; idle 11 minutes (5-minute call) starts fresh, and the old call keeps its notes and Be careful. Records without `lastActiveAt` fall back to 45 minutes from the start.
- **146 and 146b:** Be careful and STOP are saved while listening, and a false alarm is saved at once. A reload at STOP shows STOP and its reason straight away, even if the check then fails. A reload after a false alarm stays calm.
