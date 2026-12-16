# Slice 26 (#112, #113, #114): laptop and phone fit

## Listening matrix, before and after

- **Before (main, with the 480 px laptop height added):** 120 cells. 106 pass; 8 are the slice 24 expected failures (L1, L2, P1); 6 new laptop-480 cells fail (STOP at 100% and 200%, calm at 200%, both contrasts). "Be careful" at 480 passed on main and still passes (decision D: nothing changed).
- **After:** 160 cells, the 120 plus a calm "after I said it" state on every surface. All 160 pass, including the 8 former expected failures, whose marks are removed (`KNOWN_FAILURES` is empty).
- **New checks in every cell where they apply:**
  - on a wide layout at STOP, Notes are beside the advice (same top, to its right) and the newest note is fully visible
  - the never-dropped STOP lines are present
  - the reminder's colours equal the surface and text tokens (no green)
  - the status card is hidden while the reminder shows, and comes back after "I said it"

Drop steps used per cell, next to the boards: `SIDE-BY-SIDE.md`.

## Captures that change on purpose

Committed proof captures, compared with the same specs run on main (894b4de). Every other capture differs only in clock text, or not at all, and was left as it was.

- `proof/demo-path/after/levels-stop.png`: wide STOP, Notes now beside it (R1).
- `proof/long-call-check/after-past-a-cut.png`: the white reminder (R5), now in the status card's place (decision B).

Listening matrix captures (`proof-artifacts/07c-matrix`, not committed):

- **Every calm cell, on all four surfaces:** the reminder is white with a dark border and a dark "I said it" (R5). The status card is gone while the reminder shows (decision B as the designer ruled: every screen, every height); before this slice that already happened on phones at 175%+. At big text the short form is now "“This call is being recorded.”", with no "Say:" (decision E).
- **Every STOP cell on a wide layout (laptop, iPad landscape):** Notes beside STOP (R1, decision C), advice at 40% / 60% (R2). The hearing line goes first when room is short (decision A).
- **Phone STOP:** "Your notes are saved." is now the first drop (R6). Phone 175% (full height) drops only it; phone 175% visible drops it and the hearing line. Phone 200% (both heights) drops it, the hearing line and the codes line.
- **iPad portrait STOP:** unchanged (no drops).

## Full suite

`npm test` (env loaded, port 3117): 737 passed, 44 skipped, 1 failed. The failure was the colour-literal guard (test 38): it reads "#112"-style issue numbers in CSS comments as colours. I reworded those comments to "Issue 112" and re-ran test 38: 2 passed. Tests 23 and 25 were updated for decisions B and E and re-run: all pass.
