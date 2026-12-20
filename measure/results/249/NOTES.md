# Slice 249: saved call screen captures (capture only, no product change)

Seeded saved scam call (`verdict: stop`, hung up) with 4 to-do items, opened
`/mycallhelper/call?id=249-saved-call`. Keyless dev server (`next dev -p 3261`,
no API keys). 100% = app textStep 0, 200% = app textStep 4 (the repo's own
200% method, cf. tests/58-summary-fits-small-phone.spec.ts). Capture script:
`measure/249-capture.mjs`; geometry probe: `measure/249-measure.mjs`.

## Captures

- `call-saved-ipad-100.png` — 820x1180, text 100%
- `call-saved-ipad-200.png` — 820x1180, text 200%
- `call-saved-phone-100.png` — 360x780, text 100%
- `call-saved-phone-200.png` — 360x780, text 200%

## Checkbox geometry (measured, all four configs)

Every to-do checkbox: left edge x=56, 28x28 box, 16px gap to label, identical
across items. Box top vs first-line text top: -1px at 100%, -4px at 200%
(uniform — the box rides 4px above the text top at 200%). Boxes are on-grid
and mutually aligned; no item is offset relative to the others.

## Visible defects for the designer

1. Phone 360 @200%: verdict heading "Scam warning" wraps to two lines under
   the stop icon ("Scam / warning") — cramped against the icon.
2. Phone 360 @200%: "Delete this call" button label wraps to two lines
   ("Delete this / call") inside the button.
3. Phone 360 @200%: section headings wrap to 2-3 lines ("WHAT THE / CALL WAS /
   ABOUT"). Reflow is expected; designer to rule whether acceptable.
4. All configs @200%: each checkbox sits 4px above its label's first-line top
   (1px at 100%). Uniform, but the box looks slightly high next to large text.
5. Only bank + 3 generated to-dos render (a 4th seeded item is cut by
   MAX_GENERATED_TODOS). By design — noted so the designer doesn't read it as
   a layout cut-off.

## Non-defect note

The red "1 Issue" pill overlapping content in the captures is the Next.js
dev-server overlay, not product UI — please ignore it.
