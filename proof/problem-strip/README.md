# Problem strip (issue 149), slice 41 step 2d part 2

A problem (c or d) during **Be careful** or **STOP**. PR 138 draws no problem card in those states, by the designer's ruling. Instead, a strip sits under the top bar:
- the circle-! icon;
- the existing problem **title**, at today's problem-title size, weight 700, in ink;
- **Try again** as a plain text button in brand blue.

It is a polite status region, outside the advice's live region.

**Calm** still uses PR 138's problem card.

## STOP always wins (PM ruling, 19:15Z; the designer may refine it)
At STOP, the fit tries these steps in order:
1. the non-STOP drops: notes-saved, hearing line, email status, codes line;
2. the strip collapses to **one row**: the icon and Try again. The title stays as its accessible name and is still read out;
3. the strip is **hidden**;
4. only then, the steps that change STOP's own lines: cap the STOP word, a smaller call line, the first name only.

A problem at STOP comes from the listening session, because checking pauses at STOP. STOP's advice is already final.

| Cell (STOP + session drops, d) | Strip | False alarm (px) |
|---|---|---|
| 390×844, 100% | full | 544.7–588.7 |
| 320×500, 100% | full | 433.1–477.1 |
| 360×780, 200%, high contrast | one row | 523.3–624.3 |
| 320×545, 200% | hidden | 405.6–506.6 |
| iPad 1180×820, 200% | full | 619.3–669.8 |
| **320×500, 200%** | hidden | 405.6–506.6: **6.6px past the screen with or without the strip**. STOP alone doesn't fit there today; that is issue 119 (slice 39). |

Each cell's numbers are in `stop-d-*.json`, with a screenshot `stop-d-*.png` beside it. Be careful with the strip: `careful-d-390x844-100.png`. N1 and N2 in `../interruptions/` now show the strip.

## Earlier measurement (before the ruling)
At 320×500 and 200%, the full strip was **308px** tall: the title wrapped to 4 lines, plus the Try again row. STOP's Hang up line ended 4.6px below the screen.
