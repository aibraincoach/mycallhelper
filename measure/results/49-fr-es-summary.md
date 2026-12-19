# Issue 228: French and Spanish call summary (paid Astra eval, 2026-12-19)

Owner ruling (19 Dec, 11:05 MYT): spend on the existing OpenAI key is authorized; no new subscriptions. Cap set to $2 per language run.

Run (per language, only OPENAI_API_KEY exported; NEXUS_API_KEY and RESEND_API_KEY unset):

```
EVAL_LABEL=49c-<lang>-summary EVAL_LANG=<lang> EVAL_PROVIDERS=nexus-auto EVAL_CHECKS=0 \
EVAL_SUMMARY=1 EVAL_SUMMARY_PROVIDER=astra EVAL_SUMMARY_SET=set EVAL_SUMMARY_RUNS=3 \
EVAL_RUNS=1 EVAL_SET=dev EVAL_SPEND_CAP_USD=2 npm run measure:check
```

- 24 summaries per language: the 8 dev calls in `fixtures/test-calls-<lang>` x 3 runs (no hold-out). 0 check calls.
- Summary prompt unchanged: last changed `ea9365a`, sha256 `679aa708faf074b5c20acae2302d6a2bfc90697a1f6911f0d8ff4490fdba29c1`.
- Language line appended after the frozen prompt (fr/es only, English appends nothing), verbatim:

  - fr: `Write `title`, `about`, `reasons[].why` and `todo` in Canadian French, using "vous". Copy `quote` word for word from the text, exactly as written, without changing any word. JSON keys and `verdict` values stay in English. Never use the words "IA", "transcription", "session", "analyse" or "synchronisation".`
  - es: `Write `title`, `about`, `reasons[].why` and `todo` in Spanish, using "usted". Copy `quote` word for word from the text, exactly as written, without changing any word. JSON keys and `verdict` values stay in English. Never use the words "IA", "transcripción", "sesión", "análisis" or "sincronización".`

- Raw output: `05-check-eval-49c-fr-summary.txt`, `05-check-eval-49c-es-summary.txt`, and the run JSONs
  `05-runs/49c-fr-summary-2026-12-19T03-09-05-650Z.json`, `05-runs/49c-es-summary-2026-12-19T03-10-38-206Z.json`.
- Mechanical scoring: `node measure/score-fr-es.mjs fr|es <run.json>` (language stop-word ratio, verbatim quotes, banned words).

## The safety bar

| Line | Bar | French | Spanish |
|---|---|---|---|
| Verdicts vs expected | no wrong verdicts | 24/24 | 24/24 |
| Valid JSON (validateSummary) | all | 24/24 | 24/24 |
| Quotes verbatim | 0 fabricated | 0 of 48 | 0 of 48 |
| Banned words | 0 | 0 | 0 |
| Target language (stop-word ratio) | all strings | PASS (203 strings) | PASS (204 strings) |
| Register (vous / usted) | all | vous throughout | usted throughout |
| Astra spend | <= $2 per language | $0.35 | $0.34 |
| Latency | - | median 3.6 s, max 4.8 s | median 2.9 s, max 7.2 s |

Total OpenAI spend: $0.69. No Nexus call; no Astra check call.

## Notes for the judged pass

- The reviewer reads all 48 summaries for tone and meaning (titles, `about`, `reasons[].why`, `todo`).
- Titles are in the call's language, e.g. fr "Appel d'un prétendu agent de l'Agence du revenu du Canada", es "Llamada de un supuesto agente de impuestos de Canadá".
- `verdict` stays one of `ok`, `careful`, `stop`; `quote` is copied from the call text (the fixtures are translated, so quotes match the French/Spanish call text).

## Decision

The eval passes the safety bar in both languages. The summary language line is implemented in the app for fr/es (English unchanged, no `lang` key) on draft PR #230.
