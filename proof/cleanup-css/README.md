# Drop legacy summary CSS (chore/drop-legacy-summary-css)

- Removed unused global `.call-summary` … `.summary-failed` block from `app/globals.css` (~135 lines).
- Kept `.page-content:has([data-testid="call-summary"])` (layout hook; CallScreen uses module classes).
- `tests/35-design-port-wave7-summary-proof.spec.ts`: 3/3 pass; `proof/design-port/wave-7/*.png` byte-identical to pre-change HEAD.
- Full `npm test`: **316 passed, 2 skipped** @ `MCH_TEST_PORT=3114` (~7.5m), 2026-12-16.