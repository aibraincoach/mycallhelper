# Wave C proof bundle

## Automated (`npm test`)

- **286 tests** (includes 48-config matrix, listening screen, reload/verdict, jump-to-newest, no-sound).
- Matrix captures: `07c-matrix/*.png` plus measurement `.txt` per config.

## Paid (`npm run measure:listening-07c`)

Runs three times on `fixture:sample-call` with live `/api/check`. Results under `measure/results/07c/` (`e2e-summary.txt`, per-run JSON).

## Before / after

**Before (wave A):** listening showed placeholder §4.8 problem panels and D3 text-only; no Advice three-state UI, no live drop orders, no #16 reminder.

**After:** calm / Be careful / STOP panels per mockups, Notes stick + Jump to newest, phone reminder (#16 option 1), fit engine drop orders, scripted dev source for offline matrix.

See `matrix-side-by-side.md` for mockup pairing.