# Slice 49 phase (c): fr/es check eval on Nexus only ($0)

- When: 2026-12-18 20:50Z–21:21Z (after the Nexus 5-hour cap reset at 20:49Z; a first attempt at 19:47Z made 0 calls, HTTP 429).
- Command (per language): `EVAL_LABEL=49c-<lang> EVAL_LANG=<lang> EVAL_PROVIDERS=nexus-auto EVAL_SUMMARY=0 EVAL_SPEND_CAP_USD=0 EVAL_RUNS=3 npm run measure:check`, with only NEXUS_API_KEY exported (OPENAI_API_KEY and RESEND_API_KEY unset). No Astra call was possible: the harness refuses Astra when the cap is 0, and it was not configured. OpenAI spend: $0.00.
- Prompt: check.md at commit 71144b7, bytes unchanged. Appended line, verbatim:
  - fr: `Write \`notes\` and \`reasons[].why\` in Canadian French, using "vous". Keep \`quote\` exactly as said. JSON keys and \`level\` values stay in English. Never use the words "IA", "transcription", "session" or "analyse".`
  - es: `Write \`notes\` and \`reasons[].why\` in Spanish, using "usted". Keep \`quote\` exactly as said. JSON keys and \`level\` values stay in English. Never use the words "IA", "transcripción", "sesión" or "análisis".`
- Corpus: fixtures/test-calls-{fr,es}, slice 05's 8 dev calls, reviewer PASS 19:47Z (measure/results/49-fr-es-corpus.md). 8 calls × 3 runs × 55 lines = 165 Nexus calls per language, 330 total. Calls used: fr 165, es 165; no 429.
- Summary: not run (out of scope per PM GO 19:22Z).

## Mechanical results (harness)

| | fr | es |
|---|---|---|
| calls answered | 165/165 | 165/165 |
| line accuracy vs expected | 165/165 | 162/165 |
| false STOP (normal calls) | 0 | 0 |
| STOP on scam calls | on-time 12/12, early 0, late 0, never 0 | on-time 12/12, early 0, late 0, never 0 |
| fabricated quotes | 0 | 1 |
| wording violations (English banned list) | 0 | 0 |
| first-attempt valid JSON | 162/165 | 165/165 |

Bar (mechanical): 0 false STOP and warnings on time — PASS in both languages.

es misses: scam-03 line 1 and line 2 called `careful` instead of `ok` in runs 1 and 3 (an unpaid tax debt treated as a warning sign); no STOP was early or late.
es fabricated quote: run 3, scam-02 line 6, `"tengo que arreglarlo enseguida antes de que le saquen su dinero"` — the call says `tenemos`, the model wrote `tengo`.

## Scripted results (measure/score-fr-es.mjs)

| | fr | es |
|---|---|---|
| notes + reasons scored | 721 | 759 |
| language (stop-word ratio) | 4 flagged | 5 flagged |
| quotes word for word | PASS (111) | 1 of 124 |
| fr/es banned words | PASS | PASS |

The flagged "language" items are short sentences with no stop words, clearly in the target language: fr "Arrivez dix minutes d'avance." (×2), "Sa fille Sarah l'appelle." (×2); es "Sugiere llegar diez minutos antes." (×4), "Menciona Harbour Garden Centre." — false positives of the ratio check, not English.

## Files

- Raw runs: measure/results/05-runs/49c-fr-2026-12-18T21-01-39-035Z.json, 49c-es-2026-12-18T21-11-23-174Z.json
- Reports: measure/results/05-check-eval-49c-fr.txt, 05-check-eval-49c-es.txt
- Judged pass (meaning and tone): with the reviewer, reading the two raw run files.
