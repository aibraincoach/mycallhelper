# Slice 14 waves 4–6 — Listening (calm / careful / STOP)

Branch `feat/49-waves-4-6-listening` · worktree `port-14-listening` · behaviour from PR #42 @ `1ef61ed`, presentation from `design/canvas/*Listen*` and `*Stop*` artboards.

## Tests

Full `npm test` log: `npm-test-output.txt` (port **3118**, `MCH_TEST_PORT=3118`).

Matrix captures: `tests/24-listening-matrix.spec.ts` writes `proof/07c-matrix/` PNGs per config.

## Designer gate proof

- **24** artboard-vs-app composites: `side-by-side-listening-<viewport>-<state>-<100|200>.png` (4 viewports × 3 states × normal/XL).
- Map / pairing notes: `ARTBOARD-VS-PACKET.md`. Capture config: `playwright.design-port.config.ts`, `measure/design-port-listening.measure.ts`.
- **§9 E2E** (`measure:listening-07c`, 3 runs on this branch): `measure-07c-run-final.log`, `measure/results/07c/e2e-summary.txt` (also copied here as `measure-07c-summary.txt`). Run used `MCH_TEST_PORT=3116`; Nexus was rate-limited → Astra fallback on all checks.

## Notes

- Wide **STOP** at 200% on short laptop height uses artboard-aligned CSS tighten (hearing/codes) where packet drop steps are phone-only.
- **Phone STOP** hides the notes panel (PhoneStop artboard); **Pad/Lap** keep notes visible (PadLStop artboard).