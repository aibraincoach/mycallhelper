# Slice 24 (#83): layout proof gaps

Tests only. No app code or CSS changed; each failing cell is recorded as an
expected failure that names its finding, and the PM files the issues.

## Failing cells (8, all in the listening matrix at visible heights)

| Finding | Cells | What is cut off |
|---|---|---|
| L1 | laptop-visible (1366x630) STOP at 100% and 200%, contrast off and on (4) | Every STOP line shows (STOP, Hang up, I hung up, the helper's number, false alarm). The Notes panel under the STOP card is cut off at the bottom of the screen after every drop step; at 200% the advice panel also needs 28px of scrolling. |
| L2 | laptop-visible calm at 200%, contrast off and on (2) | The calm advice panel needs 14-18px of scrolling; no drop step applies. |
| P1 | phone-visible (360x700) STOP at 200%, contrast off and on (2) | STOP is whole; the "Your notes are saved" line below it is cut off by 3px after every drop step. |

Captures and measures: `failing-cells/<cell>.png` and `.txt`.

## No other failures

- Listening matrix at full heights, at visible heights for the iPad (both ways), and on the phone at 175%: all pass.
- Wave A with the new vertical-clipping check (R3) and Welcome's pinned-bar check: every existing cell still passes.
- The new screens (R4) pass at every size and step they run at: Problems a-e, My calls empty, Welcome edit, summary calm / Be careful / failed, the /demo start screen, and the open Text size panel. The Text size panel is skipped at the 6 sizes where the controls are not folded behind "Text size".
- `proof/layout-proof/matrix-summary.txt`: 202 cells, 202 pass.

## R5

The slice 12 proof README in the repo already says 64 cells, matching its
`matrix-summary.txt` (64 lines). The 128 was in the mission's private copy of
that README, which is corrected.

## Run time (same machine, nothing else running)

- `tests/24` + `tests/31` on main: 112 tests, 200 s.
- After: 316 tests (310 run, 6 skipped), 506 s: **+306 s** (about 5 minutes).
- Full `npm test` after (env loaded, port 3115): 675 passed, 44 skipped, 0 failed, 13.0 min. On main the same suite ran 469 tests in 8.7-11 min.
