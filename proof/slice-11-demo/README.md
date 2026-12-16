# Slice 11 — sample call demo (#23)

Branch `feat/11-sample-demo` (worktree `demo-11`), stacked on design-port integration + listening waves 4–6.

## Entry (PM D1)

- `/mycallhelper/demo` → sample playback on the real listening path.
- Empty My calls: link **Try a sample call** (`data-testid="try-sample-call"`).

## Proof

- `tests/37-demo-sample.spec.ts` — route, empty link, static WAV.
- Design captures: `measure/design-port-demo.measure.ts` → `proof/slice-11-demo/` (run `npx playwright test -c playwright.design-port.config.ts measure/design-port-demo.measure.ts`).
- Full suite: `MCH_TEST_PORT=3110 npm test` (see `npm-test-output.txt` when captured).

## Packet

`docs/build-packet.md` §4.2 empty state + §4.4 sample pill amended in this PR.