# Slice 26 (#112, #113, #114, #106): laptop and phone fit

## Listening matrix, before and after

- **Before (main, with the 480 px laptop height added):** 120 cells. 106 pass; 8 are the slice 24 expected failures (L1, L2, P1); 6 new laptop-480 cells fail (STOP at 100% and 200%, calm at 200%, both contrasts). "Be careful" at 480 passed on main and still passes (decision D: nothing changed).
- **The designer's "nothing in the advice may scroll" check,** added to the matrix and run on the first build of this slice (77f2911): 18 cells fail. All are calm on wide screens at 200% (and at 480 at 100%), where the "Hang up if..." card scrolled inside itself and was still marked ok.
- **After:** 215 cells, all pass:
  - the 120 from main
  - a calm "after I said it" state on every surface
  - the phone at 360 x 640
  - a 390 x 664 phone

  The 8 former expected failures pass and their marks are removed (`KNOWN_FAILURES` is empty).
- **Checks in every cell where they apply:**
  - nothing in the advice scrolls inside itself
  - on a wide layout at STOP, Notes are beside the advice (same top, to its right) and the newest note is fully visible
  - the never-dropped STOP lines are present
  - the reminder's colours equal the surface and text tokens
  - the status card is hidden while the reminder shows, and comes back after "I said it"
  - the hearing line is a fixed 16px
  - the Notes pills are a fixed 18px, don't wrap, and stay inside the Notes panel
  - the STOP email line is the light STOP text, 18px, on one line

Drop steps used per cell, next to the boards: `SIDE-BY-SIDE.md` (the build captures are in `app/`).

## Review round 2 (blocked at c5ade7e; designer rulings 00:39Z)

`tests/24c-stop-long-names.spec.ts`: STOP with "Grandma Margaret", "Christopher Johnson" and "Maximiliana-Bartholomea", at 360x700, 360x640, 320x568 and 1366x480, at 100/150/200%, both contrasts (72 cells). Each cell checks:

- the five (STOP, Hang up, I hung up, the helper's number, This is a false alarm) are fully on the screen and inside the red panel
- the emailed line is not cut off at the side, takes at most two lines and keeps the whole name
- the call line keeps the name

The file also has a test of the last step at 320 x 545 and 200%, and the #118 focus-ring test.

- **Before (c5ade7e):**
  - 34 cells fail: the emailed line cut off at the side (18), "This is a false alarm" off the screen (16), the helper's number cut off by the panel (6)
  - the focus-ring test fails
- **After:** all pass. The 150% phone cells in the main matrix failed 16 times before (the "Hang up if..." card scrolled inside itself) and now pass.

What changed:

- **The emailed line wraps to two lines** with a long name (designer). It is still white and a fixed 18px, and it still drops in its usual place when room runs out. The name is never shortened. The live fit also counts any text cut off at the side as overflow.
- **Two last STOP steps on every surface:** a smaller call line (150%), then only the first word of the name ("Call Christopher: 416-555-0123"). The number and the other four are never dropped.
- **Phone calm (designer 01:24Z):** the one-sentence card no longer has a 30% cap and is no longer hidden at 175%+. It takes the room it needs and Notes shrink. It never scrolls inside itself, and it goes only when the newest note would otherwise be cut off. The matrix checks both ways: the card shows unless that step ran, and with the step undone the newest note would be cut off.
- **The Notes pills (Issue 118)** carry the app's focus ring (`.button:focus-visible`'s width, colour and offset).

## Phone calm, final (designer 01:24Z and 01:55Z; reviewer at 9663829)

- **Drop order on a phone in calm:** the hearing line, the calm second line, the "Hang up if..." card, then the reminder's short form. Each step runs only when the newest note would otherwise show fewer than two lines (or less than all of it, if shorter).
- **Matrix checks, both ways:** the card is never dropped while the calm line shows, and it is dropped only when two lines of the newest note would not fit with it.
- **Before (9663829):** 16 phone cells fail (8 on the order, 8 on the two lines). **After:** all pass, except two known cells.
- **Known, for the designer:**
  - At 360 x 700 and 150% after "I said it", the card goes (a readable newest note wins).
  - At 360 x 640 and 200% with the reminder, the newest note is 5 px short of two lines after every step. These two cells are marked as expected failures (Issue 119).

## Advice column width

On the laptop the advice column is 546 px at 100-150% (40% of 1366, as the boards and SPEC W2 say); it was a fixed 472 px before. It is 60% (819 px) at 175-200%. The iPad in landscape is unchanged at 472 px (40% of 1180).

## Captures that change on purpose

Committed proof captures (compared with the same specs run before this slice). Every other capture the suite rewrites differs only in clock text or capture timing, and was left as it was.

- `proof/demo-path/after/levels-stop.png`: wide STOP, Notes beside it (R1). The hearing line is 16px and the pills 18px.
- `proof/demo-path/after/levels-careful.png`: the 16px hearing line and the 18px pills.
- `proof/long-call-check/after-past-a-cut.png`: the white reminder in the status card's place (R5, decision B). The reminder line's height follows the board.
- `proof/slice-13/stop-emailed-*.png` (4): the emailed line on STOP is white and 18px, its tick aligned to the first line (#106). Notes are beside STOP on wide layouts.

Listening matrix captures (`proof-artifacts/07c-matrix`, not committed):

- **Every calm cell, on all four surfaces:** the white reminder (R5), the status card hidden while it shows (B), the 16px hearing line and the 18px pills.
- **Wide calm cells:** where room is short, the one-sentence card.
- **Every wide STOP cell:** Notes beside STOP (R1, C), and 40% / 60% columns (R2).
- **Phone STOP:**
  - "Your notes are saved." drops first (R6)
  - the email line drops before the codes line (reviewer)
  - the email line is white, 18px, on one line (#106)
- **Phone calm at 175% and 200%:** the two pills sit on their own line under "Notes" (designer ruling A).

## Full suite

`npm test` (env loaded, port 3117) on the final build: 899 passed (including the 2 expected failures), 44 skipped, 0 failed.
