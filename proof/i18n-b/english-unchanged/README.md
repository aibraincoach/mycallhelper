# English unchanged with the language selector off

Slice 49 (issue 14), planner gate on PR #183. Proves that English users see the same app at head
`67ccd89` as on main `923da46` (the main the branch is based on), with the language selector off
(`LANGUAGE_SELECTOR_ON = false`; no `?lang=`).

## Method

`proof/i18n-a/capture.spec.ts` (38 screens/states × 2 widths 390/1180 × 100%/200% × normal/high
= 300 cells) was run twice, once on each commit, in separate worktrees:

    CAPTURE_DIR=<dir> MCH_TEST_PORT=<port> npx playwright test -c proof/i18n-a/capture.config.ts

- before: main `923da46`
- after: head `67ccd89`

`node proof/i18n-a/compare.mjs <before> <after>` compares PNGs byte for byte (and pixel by pixel
when bytes differ) and requires the text dumps to be identical. Two small fixes were made to the
phase-a capture harness so it runs on current main: the base config's `globalTeardown` path is
resolved from the repo root, and the full-tab selector uses the current tab name "Everything said".

## Result (`compare.txt`)

- **PNG:** 300 cells; **275 byte-identical**; the other 25 differ by 1–101 pixels, all on listening
  and sample-call screens, in the top-bar wave/timer box (x≈109–110, y 5–50 on 390 and x≈214–215,
  y 5–52 on 1180) — the animated sound-wave frame and the 1-second timer at capture time.
- **Text:** 300 cells; **299 identical**; the one difference is the listening timer tick
  (`Problem, 1 second` vs `Problem, 0 seconds`) in `listening-problem-c__390-100-high.txt`.
- No missing or extra cells.

Sample before/after pairs are kept here: welcome first visit (390, 100%, normal), My calls with
calls (1180, 200%, normal), STOP summary (390, 100%, normal), Listening calm (390, 100%, normal).
