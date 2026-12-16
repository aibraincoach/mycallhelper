# Welcome wave 1 — designer gate notes

Under the designer gate, **the artboard wins on layout and visuals**; packet copy/tests were updated to match except where noted below.

## Matched to artboard

| Item | Source |
|------|--------|
| Action buttons | Inside helper card (`Welcome.dc.html`) — slice 06 fixed bottom bar withdrawn for Welcome |
| Placeholders | For example, Sarah / name@example.com / So you can call them |
| Good to know (3 bullets) | Artboard wording; storage + browser history in one bullet |
| Top bar on Welcome | 20px title, 13px subtitle, 40px logo tile |

## Flagged for designer (kept in app)

| Item | Why |
|------|-----|
| **Recording reminder** (#16 legal) | Not on artboard — styled like other Good to know bullets; needs designer placement (`data-designer-flag="recording-reminder-placement"`) |
| **Phone 360 layout** | Card stacks below tinted box; Save/Skip sit far down — see `proof-artifacts/phone-360-button-position.txt` and side-by-sides — confirm scroll vs layout change |

## Regenerate proof

```bash
MCH_TEST_PORT=3112 MCH_CANVAS_PORT=3199 npx playwright test -c playwright.design-port.config.ts
```