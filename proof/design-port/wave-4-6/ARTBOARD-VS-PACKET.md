# Listening waves 4–6 — artboard vs app

Source artboards: `design/canvas/{PadL,PadP,Lap,Phone}{Listen,Stop}{,XL}.dc.html`.

| State | Artboard used in side-by-side | Note |
|--------|-------------------------------|------|
| **calm** | Matching `*Listen*` | App dismisses #16 recording reminder (“I said it”) before capture so the calm layout matches the artboard. |
| **Be careful** | `*Listen*` (shell only) | No separate careful artboard in canvas v3; amber status is app-only on the Listen chrome. |
| **STOP** | Matching `*Stop*` | Wide layouts show notes column per PadLStop; phone uses saved-notes hint per PhoneStop. |

Captures: `side-by-side-listening-<viewport>-<state>-<100|200>.png` (artboard left, app right).