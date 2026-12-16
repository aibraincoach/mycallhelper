# Slice 26: laptop and phone fit, boards beside the build

Boards: `design/laptop-fit/` (and `design/canvas/PadLStop*`, rendered offline at 1180 x 740, so their web font falls back) on PR #72's branch. Build: `tests/24-listening-matrix.spec.ts` captures, normal contrast. The matrix height is the whole visible page, as on the boards: 630 is `laptop-visible`, 480 is `laptop-h480`, and the phone at 700 is `phone-visible`.

| Board | Board picture | Build | Board drops | Build drops |
|---|---|---|---|---|
| LapStop 630 (100%) | ![](boards/LapStop630.png) | ![](build/laptop-visible-stop-100-off.png) | none | none |
| LapStop 480 (100%) | ![](boards/LapStop480.png) | ![](build/laptop-h480-stop-100-off.png) | email, Why | hearing line |
| LapStopXL 630 (200%) | ![](boards/LapStopXL630.png) | ![](build/laptop-visible-stop-200-off.png) | none | hearing line |
| LapStopXL 480 (200%) | ![](boards/LapStopXL480.png) | ![](build/laptop-h480-stop-200-off.png) | email, codes, smaller STOP | hearing line, email, Why, codes |
| LapCalm 630 (100%, after I said it) | ![](boards/LapCalm630.png) | ![](build/laptop-visible-said-100-off.png) | none | none |
| LapCalm 480 | ![](boards/LapCalm480.png) | ![](build/laptop-h480-said-100-off.png) | none | none |
| LapCalmXL 630 | ![](boards/LapCalmXL630.png) | ![](build/laptop-visible-said-200-off.png) | none | none |
| LapCalmXL 480 | ![](boards/LapCalmXL480.png) | ![](build/laptop-h480-said-200-off.png) | calm line | none |
| LapSay 630 (100%, reminder) | ![](boards/LapSay630.png) | ![](build/laptop-visible-calm-100-off.png) | none | none |
| LapSay 480 | ![](boards/LapSay480.png) | ![](build/laptop-h480-calm-100-off.png) | none | none |
| LapSayXL 630 | ![](boards/LapSayXL630.png) | ![](build/laptop-visible-calm-200-off.png) | none | none |
| LapSayXL 480 | ![](boards/LapSayXL480.png) | ![](build/laptop-h480-calm-200-off.png) | short reminder | none |
| PhoneStopXL 700 | ![](boards/PhoneStopXL700.png) | ![](build/phone-visible-stop-200-off.png) | notes saved | notes saved, hearing line, codes |
| PadLStop (iPad landscape 740, 100%) | ![](boards/PadLStop.png) | ![](build/ipad-landscape-visible-stop-100-off.png) | (not drawn) | none |
| PadLStopXL (iPad landscape 740, 200%) | ![](boards/PadLStopXL.png) | ![](build/ipad-landscape-visible-stop-200-off.png) | (not drawn) | none |

## Reading the drops

- **Order:** matches the boards everywhere: the hearing line (decision A), then email, Why, codes, and the smaller STOP word.
- **Laptop:** the build never needs more steps than the board. At 480 and 200% it uses four steps (hearing, email, Why, codes) and does not need the smaller STOP word; at 480 and 100% the hearing line alone is enough. Calm at 480 and 200% fits with no drop, because the reminder takes the card's place (decision B). LapCalmXL / LapSayXL at 480 use their step only on the boards.
- **Phone STOP at 200% / 700:** the build needs MORE steps than the board: "notes saved", the hearing line and the codes line, where the board needs only "notes saved". With only "notes saved" gone, the screen is still 183 px too tall. The main cause is the "I emailed Sarah" line: in the build it is 0.82 x the text size and wraps to 2 lines (119 px); on the board it is one small 16 px line. Its colour and size are #106 (designer), not this slice. The false-alarm link is also larger in the build than on the board.
- **iPad landscape (decision C):** Notes are now beside STOP, as on its boards.

Differences that are not about fitting (type weights, the email line's colour and size (#106), the Notes tab pills) are left as they are, per the spec.
