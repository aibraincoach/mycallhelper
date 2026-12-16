# Demo sample hearing line fix

**Bug:** Sample WAV gaps triggered `quiet` hearing copy blaming the phone speaker.

**Fix:** `startListening(..., { demoPlayback: true })` when `CallRecord.demo` pins the hearing monitor to `hearing`.

**Proof:**
- Unit: `tests/18-listening-logic.spec.ts` — `pinHearing` through 100s silence.
- E2E: `tests/37-demo-sample.spec.ts` — 11s wait on `/demo`, `data-state=hearing`, no "Turn up your phone".
- Screenshot: `demo-hearing-after-fix.png` (captured at t≈0 before the 11s wait).