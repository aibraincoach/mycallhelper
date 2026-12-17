# Slice 26: laptop and phone fit, boards beside the build

Boards: `design/laptop-fit/` and `design/canvas/PadLStop*` (rendered offline at 1180 x 740, so the web font falls back), from PR #72's branch. Build: `tests/24-listening-matrix.spec.ts` captures in `app/`, normal contrast. The height is the whole visible page, as on the boards: 630 is `laptop-visible`, 480 is `laptop-h480`, and the phone at 700 is `phone-visible`.

| Board | Board picture | Build | Board drops | Build drops |
|---|---|---|---|---|
| LapStop 630 (100%) | ![](boards/LapStop630.png) | ![](app/laptop-visible-stop-100-off.png) | none | none |
| LapStop 480 (100%) | ![](boards/LapStop480.png) | ![](app/laptop-h480-stop-100-off.png) | email, Why | hearing line, email |
| LapStopXL 630 (200%) | ![](boards/LapStopXL630.png) | ![](app/laptop-visible-stop-200-off.png) | none | none |
| LapStopXL 480 (200%) | ![](boards/LapStopXL480.png) | ![](app/laptop-h480-stop-200-off.png) | email, codes, smaller STOP | hearing line, email, Why, codes |
| LapCalm 630 (100%, after I said it) | ![](boards/LapCalm630.png) | ![](app/laptop-visible-said-100-off.png) | none | none |
| LapCalm 480 | ![](boards/LapCalm480.png) | ![](app/laptop-h480-said-100-off.png) | none | none |
| LapCalmXL 630 | ![](boards/LapCalmXL630.png) | ![](app/laptop-visible-said-200-off.png) | none | one-sentence card |
| LapCalmXL 480 | ![](boards/LapCalmXL480.png) | ![](app/laptop-h480-said-200-off.png) | calm line | one-sentence card, calm line |
| LapSay 630 (100%, reminder) | ![](boards/LapSay630.png) | ![](app/laptop-visible-calm-100-off.png) | none | none |
| LapSay 480 | ![](boards/LapSay480.png) | ![](app/laptop-h480-calm-100-off.png) | none | none |
| LapSayXL 630 | ![](boards/LapSayXL630.png) | ![](app/laptop-visible-calm-200-off.png) | none | short reminder, one-sentence card |
| LapSayXL 480 | ![](boards/LapSayXL480.png) | ![](app/laptop-h480-calm-200-off.png) | short reminder (and the one-sentence card, drawn) | short reminder, one-sentence card |
| PhoneStopXL 700 | ![](boards/PhoneStopXL700.png) | ![](app/phone-visible-stop-200-off.png) | notes saved | notes saved, hearing line, email |
| PadLStop (iPad landscape 740, 100%) | ![](boards/PadLStop.png) | ![](app/ipad-landscape-visible-stop-100-off.png) | (not drawn) | none |
| PadLStopXL (iPad landscape 740, 200%) | ![](boards/PadLStopXL.png) | ![](app/ipad-landscape-visible-stop-200-off.png) | (not drawn) | none |

Long helper names on STOP (review round 2): [stop-christopher-360x700-100](app/stop-christopher-360x700-100-off.png) (none), [stop-maximiliana-320x568-100](app/stop-maximiliana-320x568-100-off.png) (notes saved), [stop-christopher-320x568-200](app/stop-christopher-320x568-200-off.png) (notes saved, hearing line, email, codes, smaller STOP, smaller call line), [stop-grandma-1366x480-200](app/stop-grandma-1366x480-200-off.png) (hearing line, email, Why, codes, smaller STOP, smaller call line), and [the last step at 320 x 545, 200%](app/stop-christopher-320x545-200-off.png) ("Call Christopher: 416-555-0123").

## Phone at 150% (designer 01:24Z and 01:55Z)

The "Hang up if..." card takes the room it needs. On a phone the calm second line goes first, then the card, each only when the newest note would otherwise show fewer than two lines (reviewer). At 360 x 700 after "I said it" the card goes for that reason; the designer rules on it.

| Screen | Build | Drops |
|---|---|---|
| 360 x 780, calm (reminder showing) | ![](app/phone-calm-150-off.png) | hearing line, calm line, card |
| 360 x 700, calm (reminder showing) | ![](app/phone-visible-calm-150-off.png) | hearing line, calm line, card |
| 360 x 780, after "I said it" | ![](app/phone-said-150-off.png) | calm line |
| 360 x 700, after "I said it" | ![](app/phone-visible-said-150-off.png) | calm line, card |

More build captures: [phone-said-150](app/phone-said-150-off.png) (calm line), [phone-visible-said-150](app/phone-visible-said-150-off.png) (calm line, card), [phone-calm-200](app/phone-calm-200-off.png) (hearing line, calm line, card), [phone-visible-calm-200](app/phone-visible-calm-200-off.png) (hearing line, calm line, card), [phone-390-visible-stop-200](app/phone-390-visible-stop-200-off.png) (notes saved, hearing line, email), [phone-h640-stop-200](app/phone-h640-stop-200-off.png) (notes saved, hearing line, email, codes).

## Reading the drops

- **Order:** it matches the boards and the designer's rulings.
  - Wide STOP: the hearing line (decision A), the email line, "Why", the codes line, then the smaller STOP word.
  - Phone STOP: "notes saved", the hearing line, the email line, the codes line, then the smaller STOP word. The email line now drops before the codes line, as on wide screens (reviewer).
  - Wide calm with the reminder: its short form, then the "Hang up if..." card as one sentence.
  - Wide calm after "I said it": the card as one sentence, then the calm line.
- **Nothing in the advice scrolls.** The "Hang up if..." card no longer scrolls inside itself on any cell; the matrix now fails any part of the advice that does.
- **Laptop:** the build never needs more steps than the board.
  - STOP at 480 and 200% uses the hearing line, email, Why and codes, but not the smaller STOP word.
  - Calm at 480 and 200% with the reminder uses the reminder's short form and the one-sentence card, which matches LapSayXL480.
  - After "I said it" it uses the one-sentence card and the calm line; LapCalmXL480 shows the calm line gone.
- **Phone STOP at 200% / 700:** the board drops only "notes saved". The build drops "notes saved", the hearing line and the email line, and keeps the codes line. The email line is now white and a fixed 18px (#106); a long name wraps it to two lines.
- **Long helper names (review round 2):**
  - The emailed line wraps to two lines and is never cut off.
  - The last two STOP steps on every surface are a smaller call line, then only the first word of the name.
  - The five lines always show.
- **Phone calm (designer 01:24Z and 01:55Z; reviewer):** the one-sentence card takes the room it needs and Notes shrink. The calm second line goes first, then the card, then the reminder's short form, each only when the newest note would otherwise show fewer than two lines. Nothing scrolls inside itself.
- **iPad landscape (decision C):** Notes are beside STOP, as on its boards.
- **Fixed sizes (designer):**
  - "I can hear the call." is a fixed 16px.
  - The Notes pills are a fixed 18px and never wrap. On a phone at big text they move under "Notes" when they don't fit beside it (designer ruling A).
  - The STOP email line is white and 18px; a long name wraps it to two lines.
  - The Notes pills carry the app's focus ring (Issue 118).
