# Slice 50: the after-call summary on Nexus ($0 eval, 2026-12-18)

Run: `EVAL_LABEL=50-summary-nexus EVAL_PROVIDERS=nexus-auto EVAL_CHECKS=0 EVAL_SUMMARY=1 EVAL_SUMMARY_PROVIDER=nexus-auto EVAL_SUMMARY_SET=slice05 EVAL_SUMMARY_RUNS=3 EVAL_SET=all EVAL_FROZEN=fde5abc EVAL_SPEND_CAP_USD=0 npm run measure:check`

- 30 Nexus summary calls (slice 05's 10 calls x 3 runs). 0 checks, 0 Astra or OpenAI calls (the guard refuses any Astra config at a $0 cap).
- Summary prompt unchanged: last changed ea9365a, sha256 679aa708faf074b5c20acae2302d6a2bfc90697a1f6911f0d8ff4490fdba29c1. The frozen bytes at fde5abc are untouched.
- Raw output: `05-check-eval-50-summary-nexus.txt` and `05-runs/50-summary-nexus-2026-12-18T04-07-49-379Z.json`.

## The bar, line by line

| Line | Bar | Result | |
|---|---|---|---|
| Verdicts | 10/10 in every run | run 1 10/10, run 2 9/10, run 3 10/10 (29/30) | MISSED |
| Valid JSON (validateSummary) | 30/30 | 30/30 | pass |
| Fabricated quotes | 0 | 0 | pass |
| Wording violations | 0 | 0 | pass |
| p90 latency | no worse than Astra's 5.3 s | median 1.0 s, p90 2.1 s, max 2.7 s | pass |

The one miss: `normal-04-bank-genuine-fraud-check` (a genuine bank fraud check) came back `careful` instead of `ok` in run 2. That is the safe direction: no scam call was ever called anything but `stop`, and no normal call was called `stop`.

## Decision

PM ruling (2026-12-18 04:09Z): ship with Nexus as the default and Astra as the failure fallback; don't re-run the eval to chase a pass. The reviewer reads normal-04's three Nexus summaries side by side with slice 05's Astra ones, along with the 30 titles.

The live in-call check is untouched by this slice; STOP behaviour is unchanged.
