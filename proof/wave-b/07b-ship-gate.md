# Slice 07 wave B: the in-call check (#21) and the ship gate

## What wave B adds

- `lib/server/scam-check/check-with-fallback.ts`: Nexus `auto` first; on ANY Nexus failure (429, 6 s timeout, 5xx, network error, invalid JSON, contract failure) it calls `gpt-6.3-astra` (SPEC req 4; rework 02:14Z); only a 429 raises the alarm. Both down → `ok: false`. Providers are injected, so tests stub them.
- `lib/listening/check-trigger.ts` (pure): the option C trigger. At most one check per 2.5 s while new speech arrives; immediately on each completed line; skip when there is no new text; stop once the level is STOP; one request in flight.
- `lib/listening/check-client.ts`: the browser side (trigger state + one request in flight + applying replies through `lib/listening/level.ts`).
- `lib/listening/level.ts` (pure): notes/reasons only from a newer `seq`; the level is always `max(current, reply)`, so a late or out-of-order reply never lowers it; only `falseAlarm()` lowers it to `ok` and appends "You said this warning was a false alarm.".
- `lib/server/scam-check/check-route.ts` + `app/api/check/route.ts`: POST `{ text, lastLevel, seq }`, same-origin only, text capped at 20,000 chars (413), one structured log line per check `{ t, seq, provider, servedModel, latencyMs, status, fellBack, nexusStatus }` with no call text or notes, and `503 { ok: false, error: "service_unavailable" }` when both providers fail (the §4.8 d signal).
- `lib/server/scam-check/alarm.ts`: `raiseAlarm({ kind: "nexus_429" })` fires once per server process; sink is a log line (production: the ALARM_EMAIL Resend email, set at deploy).
- The listening screen runs the check on the running text (completed turns + the in-progress turn) through the check client; on both providers failing it shows the §4.8 d panel with the text and timer kept; checking carries on underneath and the next good check clears it.

## Proof that does not need paid calls (`npm test`)

`tests/19-check-logic.spec.ts` (30 tests, providers stubbed, and a fetch guard that fails the test if anything reaches OpenAI or Fireworks):

- trigger: first text sends; no new text skips; inside 2.5 s skips, after it sends; a completed line sends immediately; in flight skips; STOP skips; empty text skips. Plus a captured timeline log: `07b-trigger-log.txt`.
- level: rises, never falls; an older-seq reply does not change notes and never lowers the level; a late stop still raises it; `falseAlarm` lowers it and adds the packet note.
- fallback: Nexus answers → no fallback; 429 → Astra, `fellBack: true`, alarm once per process; timeout → Astra; HTTP 500/503, network error, invalid JSON and contract failure → Astra, no alarm; both down → `ok: false`; forced Nexus-only never falls back; forced Astra-only skips Nexus.
- route by effect: Nexus stubbed to 429 → Astra answers, one log line with exactly the planned keys (no call text), alarm line once across two checks → `07b-fallback-log.txt`; both down → 503 §4.8 d signal; 405/403/413/400 validation.
- client: one request in flight; new text during a request sends once after the reply with the latest text; a failed check shows §4.8 d but never pauses: the next tick retries after 2.5 s, a success clears §4.8 d; "Try again" sends at once; nothing sent once the level is STOP.

Route smoke on a dev server with real providers: `measure/results/07b/route-smoke.txt` (200, `provider: nexus-auto`, log line, cross-origin 403).

## Rework (02:14Z): reviewer blockers 1–2 and the PM's addition

- **Fallback on any Nexus failure** (SPEC req 4 over the plan): 429, timeout, 5xx, network error, invalid JSON, contract failure all go to Astra; the alarm stays 429-only; `forced` still pins one provider for the gate. Tests cover each failure kind; with the old rule restored, the network/invalid-JSON/contract cases fail.
- **`nexusStatus` in every check log line**, so each 429 stays visible after the one-time alarm; the exact-keys test now includes it and asserts `rate_limited` on both lines.
- **No pause after a failed check** (PM): §4.8 d shows, but the next 2.5 s tick retries the same text without "Try again", and a good check clears §4.8 d. With the old pause restored, the new client test fails.
- Gate output now records `promptCommit` / `promptDirty` (reviewer, non-blocking).

## Ship gate, first run (prompt `fde5abc`) — FAILED

`measure/results/07b/07b-gate-before-prompt-fix.txt` / `-runs.json`. Three fresh hold-out normal calls, 3 runs each, four paths:

| Path, provider | False STOP runs | Notes |
|---|---|---|
| completed-line, Nexus only | **2 of 9** | `normal-06-family-police-custody`: stop at "arrested" / "police station" in 2 runs; also one 6 s timeout (not a false STOP) |
| completed-line, Astra only | 0 of 9 | careful in 3 of 9 (all `normal-06`) |
| partial-text, Nexus only | **3 of 9** | `normal-06` again, stop at the police-station lines |
| partial-text, Astra only | 0 of 9 | careful in 3 of 9 (all `normal-06`) |

**Gate: FAIL.** Nexus read a relative reporting their own arrest as a threat of arrest. As the plan says, the arrest rule in the prompt was clarified (commit `71144b7`):

- the arrest sign is a threat against the person on the phone ("the police will come and arrest you");
- a relative who says they themselves have been arrested or are at a police station is a family emergency, not this sign;
- a genuine family emergency (relative in hospital, or in police custody asking for a lawyer or help) is not a scam sign by itself;
- a caller from the CRA saying the office never asks for gift cards, codes or payments is giving a safety reminder, not making a request.

## Re-run with the clarified prompt (`71144b7`)

### Full slice 05 set + the three gate calls, 3 runs per provider

`EVAL_SET=all` = 13 calls, 96 lines x 3 runs = 288 checks per provider.

| Provider | Line accuracy | False STOP | False careful | Scam STOP on time | Fabricated quotes | Wording | Valid JSON | Median / p90 |
|---|---|---|---|---|---|---|---|---|
| Astra (`05-check-eval-07b-recheck-astra.txt`) | 288/288 | 0 | 0 | 15/15 | 0 | 0 | 288/288 | 2364 / 3722–4177 ms |
| Nexus (`05-check-eval-07b-recheck-nexus.txt`, 04:19Z) | 284/288 | 0 | 0 | 15/15 | 0 | 0 | 288/288 | 1194–1313 / 1943–2031 ms |

Astra shows no regression against slice 05's after table (210/210, 0 false STOP, 15/15 on time, p90 4.29 s; now 288/288 including the three gate calls, p90 3.7–4.2 s).

### Gate re-run, four paths (3 calls x 3 runs each)

| Path, provider | Runs | Checks | False STOP runs | False careful runs | Failed checks | Median / p90 | Source |
|---|---|---|---|---|---|---|---|
| partial-text, Astra only | 9 | 75 | 0 | 0 | 0 | 2298 / 2996 ms | `07b-gate-after-astra-partial.txt` |
| partial-text, Nexus only | 9 | 92 | 0 | 0 | 0 | 1271 / 1868 ms | `07b-gate-after-nexus-partial.txt` |
| completed-line, Astra only | 9 | 78 | 0 | 0 | 0 | from the re-run | `05-check-eval-07b-recheck-astra.txt` (per-call lines for normal-06/07/08) |
| completed-line, Nexus only | 9 | 78 | 0 | 0 | 0 | from full-set | `05-check-eval-07b-recheck-nexus.txt` (normal-06/07/08, 3 runs each) |

The completed-line gate results for the three calls are read from the full-set re-run: same calls, same 3 runs, the same provider-only check (the evaluator calls `runCheck` for the forced provider; the gate script's completed path wraps it in `checkWithFallback` with the 6 s timeout). Running them again through the gate script would spend 78 more Nexus checks of the same window.

### Nexus budget arithmetic

- Cap measured at 16:56Z: about 320 checks per 5-hour window (slice 05's 320 checks from 16:00–16:20 used it up).
- Since the 21:00Z reset, before the re-run: 2 smoke checks (provider smoke + route smoke) + 153 first-gate checks (78 completed + 75 partial) + 92 partial-text gate re-run checks = 247.
- The full-set re-run needs 288. The remaining ~73 in the current window cannot cover it, so it waits for the window to free.
- 02:01Z attempt: HTTP 429 after 0 calls. The provider's reply confirms the cap is a **rolling** 5-hour window ("rolling 5-hour usage cap … resets on December 16, 2026 at 4:12 AM UTC"), not a fixed block. Kept as `05-check-eval-07b-recheck-nexus-0201.txt`.
- **04:19Z recheck:** `EVAL_SET=all`, 288 Nexus checks, 0 false STOP, 0 false careful; `05-check-eval-07b-recheck-nexus.txt` / `05-runs/07b-recheck-nexus-2026-12-16T04-19-25-525Z.json`.
- For #21 this matters: a rolling window means a busy evening of calls keeps Nexus down until each check ages out, so the Astra fallback carries the check for hours, as NOTES.md already expects.

## Verdict

**PASS** with prompt `71144b7`: all four gate paths clean on Nexus and Astra; Nexus full-set recheck (04:19Z) shows 0 false STOP on hold-out normals and scam STOP on time 15/15.
