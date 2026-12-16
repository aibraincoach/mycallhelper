# Brand (#60) and hub front page (#70)

Status: drawn for RT's sign-off, Dec 16. Nothing in the app or on the hub changes until it is signed.

Canvas: https://claude.ai/artifact/Pwdm9p1uxok6BDzCKDRBR9 (row "Brand (#60) and hub front page (#70)").

| File | What |
|---|---|
| `tokens.css` | Colour tokens for `app/globals.css` (normal and high contrast). Spacing and type tokens are unchanged. |
| `mch-mark.svg`, `hub-mark.svg` | My Call Helper mark (speech bubble with the sound wave) and the Anti-Scam Tools hub mark (shield). |
| `palette.py` → `palette.json` | Every text and control pair, WCAG contrast computed in normal and high contrast. `python3 palette.py` |
| `contrast.py` | WCAG 2.x contrast ratio. Reproduces the build packet's own figures (16.1, 8.0, 6.1, 6.7). |
| `cvd.py` → `cvd.json` | Brand blue vs the three status colours under protanopia, deuteranopia and tritanopia (Machado et al. 2009, severity 1.0), CIE76 ΔE. |
| `gen.py` | Generates the four artboards in `artboards/` from `palette.json`. |
| `measure.js` | Renders each artboard in Chromium, reports overflow and records heights. Result Dec 16: 0 overflow on all four. |
| `reskin.js` | Injects `tokens.css` into the live app and screenshots before/after (`proof/cmp-*.png`). Shows that 58 hard-coded colours (#71) must move to tokens before the palette re-skins the app. |

Run from this folder: `python3 palette.py && python3 cvd.py && python3 gen.py && node measure.js && python3 gen.py`.
