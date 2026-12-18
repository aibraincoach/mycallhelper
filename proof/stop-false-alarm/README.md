# Slice 39 (issue 119): "False alarm" on the smallest phone

PM rulings 22:38Z and 23:44Z (provisional; the designer may change them on the PR). On phones
360px wide or less at 150-200%, the STOP order is: the notes hint, the hearing line (and the
problem strip), then `tight-stop` (STOP's gaps and padding 12px to 8px; spacing only, before any
STOP line goes), then the email line, the codes line, the smaller STOP word, the smaller call
line, the first word of the name, then `short-stop-wording` (the designer's short wordings from
150%), then `short-false-alarm` ("False alarm"; the name stays "This is a false alarm").
Where STOP still cannot fit, it scrolls; "This is a false alarm" is reachable by keyboard
(test at 320x380, 200%). No tested size needs that.

STOP at 320x500: where "This is a false alarm" ends (the screen is 500px). The same in both
contrasts. `before/` = 74f152a, `after/` = this PR, with `measure.txt` in each.

| Text | Name | Before | After | Steps used |
|---|---|---|---|---|
| 150% | Grandma / Christopher / Dr. Anne-Marie | 508.3 (8.3 over) | 488.3, fits | tight-stop |
| 150% | Maximiliana-Bartholomea | 552.9 (52.9 over) | 443.8, fits | + short wording |
| 175% | Grandma / Christopher | n/a | 458.7, fits | tight-stop |
| 175% | Dr. Anne-Marie / Maximiliana-Bartholomea | n/a | 459.1, fits ("False alarm") | all three |
| 200% | Grandma | 506.6 (6.6 over) | 486.6, fits | tight-stop |
| 200% | Christopher | n/a | 486.6, fits | tight-stop |
| 200% | Dr. Anne-Marie | 506.6 (6.6 over) | 480.7, fits ("False alarm") | all three |
| 200% | Maximiliana-Bartholomea | 551.2 (51.2 over) | 480.7, fits ("False alarm") | all three |

Before figures for 150% were measured on this branch before the ruling (9ffc8da), for 200% on 74f152a.

The 320x568 calm and "I said it" note cells that this PR's new matrix size adds are KNOWN as
issue 160 (slice 44), with their measurements in the entries.
