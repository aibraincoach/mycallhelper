# Slice 39 (issue 119): "False alarm" on the smallest phone: STOPPED, needs a designer ruling

STOP at 320x500, all STOP drop steps applied, including the new last step "False alarm".
"over" = how far "False alarm" ends below the 500px screen. Same in both contrasts.

| Text | Name | Before (74f152a) | After |
|---|---|---|---|
| 200% | Grandma Margaret | 6.6px over | fits (bottom 456px) |
| 200% | Christopher Johnson | (not measured) | fits (456px) |
| 200% | Dr. Anne-Marie Fitzgerald-Wolfe | 6.6px over | 0.7px over |
| 200% | Maximiliana-Bartholomea | 51.2px over | 0.7px over |
| 150% | Grandma / Christopher / Dr. Anne-Marie | (not measured) | 8.3px over |
| 150% | Maximiliana-Bartholomea | (not measured) | 52.9px over |

At 150% the short wordings ("Hang up now.", "Call X:") do not apply (they start at 175%), so the
long call line stays; with the long single-word name it wraps. At 200% the two long names
wrap the call line to two lines.

The matrix's new 320x568 phone (calm and after "I said it") also fails at 175-200%:
- calm 175%: newest note 81-85px of the 112px two lines need;
- calm 200% (reminder up): the advice needs 296/300px in 286/280px; the note gets 61px of 67px (one line);
- said 200%: newest note 86px of the 127px two lines need.

Per the plan: no new drops, smaller fonts or scrolling were added. `measure.txt` in each folder has the raw numbers.
