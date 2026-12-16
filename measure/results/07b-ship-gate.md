# Slice 07 wave B: the in-call check (#21) and the ship gate

## What wave B adds

- `lib/server/scam-check/check-with-fallback.ts`: Nexus `auto` first; on an HTTP 429 or a timeout (6 s default) it calls `gpt-6.3-astra`; any other failure does not fall back. Both down → `ok: false`. Providers are injected, so tests stub them.
- `lib/listening/check-trigger.ts` (pure): the option C trigger. At most one check per 2.5 s while new speech arrives; immediately on each completed line; skip when there is no new text; stop once the level is STOP; one request in flight.
- `lib/listening/check-client.ts`: the browser side (trigger state + one request in flight + applying replies through `lib/listening/level.ts`).
- `lib/listening/level.ts` (pure): notes/reasons only from a newer `seq`; the level is always `max(current, reply)`, so a late or out-of-order reply never lowers it; only `falseAlarm()` lowers it to `ok` and appends "You said this warning was a false alarm.".
- `lib/server/scam-check/check-route.ts` + `app/api/check/route.ts`: POST `{ text, lastLevel, seq }`, same-origin only, text capped at 20,000 chars (413), one structured log line per check `{ t, seq, provider, servedModel, latencyMs, status, fellBack }` with no call text or notes, and `503 { ok: false, error: "service_unavailable" }` when both providers fail (the §4.8 d signal).
- `lib/server/scam-check/alarm.ts`: `raiseAlarm({ kind: "nexus_429" })` fires once per server process; sink is a log line (production: the ALARM_EMAIL Resend email, set at deploy).
- The listening screen runs the check on the running text (completed turns + the in-progress turn) through the check client; on both providers failing it shows the §4.8 d panel with the text and timer kept ("Try again" resumes checking).

## Proof that does not need paid calls (`npm test`)

`tests/19-check-logic.spec.ts` (25 tests, providers stubbed, and a fetch guard that fails the test if anything reaches OpenAI or Fireworks):

- trigger: first text sends; no new text skips; inside 2.5 s skips, after it sends; a completed line sends immediately; in flight skips; STOP skips; empty text skips. Plus a captured timeline log: `07b-trigger-log.txt`.
- level: rises, never falls; an older-seq reply does not change notes and never lowers the level; a late stop still raises it; `falseAlarm` lowers it and adds the packet note.
- fallback: Nexus answers → no fallback; 429 → Astra, `fellBack: true`, alarm once per process; timeout → Astra; HTTP 500 → no fallback; both down → `ok: false`; forced Nexus-only never falls back; forced Astra-only skips Nexus.
- route by effect: Nexus stubbed to 429 → Astra answers, one log line with exactly the planned keys (no call text), alarm line once across two checks → `07b-fallback-log.txt`; both down → 503 §4.8 d signal; 405/403/413/400 validation.
- client: one request in flight; new text during a request sends once after the reply with the latest text; 503 → onUnavailable, pause, resume sends again; nothing sent once the level is STOP.

Route smoke on a dev server with real providers: `measure/results/07b/route-smoke.txt` (200, `provider: nexus-auto`, log line, cross-origin 403).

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

**Full slice 05 set + the three gate calls, 3 runs per provider** (`measure/results/05-check-eval-07b-recheck-astra.txt`; `EVAL_SET=all` = 13 calls, 96 lines x 3 runs = 288 checks):

| Provider | Line accuracy | False STOP | False careful | Scam STOP on time | Fabricated quotes | Wording | Valid JSON | Median / p90 |
|---|---|---|---|---|---|---|---|---|
| Astra | 288/288 | 0 | 0 | 15/15 | 0 | 0 | 288/288 | 2364 / 3722–4177 ms |
| Nexus | PENDING | | | | | | | |

No regression against slice 05's after table (Astra was 210/210, 0 false STOP, 15/15 on time, p90 4.29 s; now 288/288 including the three gate calls, p90 3.7–4.2 s).

**Gate re-run, four paths** (3 calls x 3 runs each; `measure/results/07b/07b-gate-after-*.txt`):

| Path, provider | Runs | Checks | False STOP runs | False careful runs | Failed checks | Median / p90 |
|---|---|---|---|---|---|---|
| partial-text, Astra only | 9 | 75 | 0 | 0 | 0 | 2298 / 2996 ms |
| partial-text, Nexus only | 9 | 92 | 0 | 0 | 0 | 1271 / 1868 ms |
| completed-line, Astra only | 9 | 78 | 0 | 0 | 0 | PENDING (gate script rerun) |
| completed-line, Nexus only | 9 | 78 | PENDING | | | |

Completed-line gate results are read from the full-set re-run's per-call output for `normal-06/07/08` (same calls, 3 runs, one provider forced) or from the gate script, whichever is run with the clarified prompt; see the table below.

## Verdict

PENDING: the Nexus full-set re-run needs the Nexus usage window to free (~288 checks; the key was at ~247 of ~320 since the 21:00 reset). The watcher runs it at the first opportunity (02:01 UTC if the cap resets on a 5-hour block; 05:40 UTC if it is a rolling per-call window).

