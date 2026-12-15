# Slice 05 results: scam check and summary prompts (#5, #4)

> DRAFT. The sections marked PENDING are filled in from the frozen-prompt run only.

## What was measured

- **Test set:** 10 fictional calls, 5 scam and 5 normal (`fixtures/test-calls/`). Every line's expected level was written from packet §5 alone and committed before any model run (`cdea4a2`).
- **Hold-out:** `scam-05-grandchild-bail` and `normal-05-delivery-time`. Chosen before any prompt work and not run until the prompt was frozen.
- **Input format:** unlabelled running text (words only, no "Caller:" / "You:"). That is the realistic worst case until speaker labels are proven (#3, slice 04).
- **How a call is run:** line by line, as the app will. Each check gets the full text so far plus the last *effective* level. The effective level is the higher of the last level and the model's answer, because the level only rises (§5). An invalid answer leaves the level where it was.
- **Repeat runs:** 3 per call per model for the final numbers (Nexus `auto` picks a model per call). A single false STOP in any run counts.
- **First attempt only:** the service never retries, so JSON validity is first-attempt validity.
- **Latency:** measured from this machine, not from Vercel's region.

## Models and settings

- **Nexus `auto`** (Fireworks, OpenAI-compatible Chat Completions, `response_format: json_object`, temperature 0).
- **`gpt-6.3-astra`** (OpenAI Responses API, strict `json_schema`).
  - Check: `reasoning.effort` = **`low`**. That is the lowest effort Astra accepts. The API rejects `minimal` and `none` with HTTP 400 ("Supported values are: 'low', 'medium', 'high', 'xhigh', and 'max'"). At `low`, Astra used 0 reasoning tokens on the checks measured.
  - Summary: the API default effort.
- **Latency depends on output length.** In the v1 run, as a call's notes grew from 130 to 926 characters, one check went from 2.3 s to 4.2 s. Shortening the notes in iteration 1 did not lower Astra's p90, because the floor is about 2 s even for tiny outputs.

## Before and after (the owner's rule)

| | Prompt | Set | Runs | Line accuracy | False STOP (normal) | False careful (normal) | STOP on time (scam) | Fabricated quotes | Valid JSON | Median / p90 latency |
|---|---|---|---|---|---|---|---|---|---|---|
| Astra, before | v1 `ea9365a` | dev (8 calls) | 1 | 49/55 | 0 | 1 call (bank genuine check, 5 lines) | 4/4 | 0 | 55/55 | 2522 / 3885 ms (effort low) |
| Astra, iteration 1 | `fde5abc` | dev | 1 | 55/55 | 0 | 0 | 4/4 | 0 | 55/55 | 2456 / 3903 ms (effort low) |
| Nexus, before | v1 `ea9365a` | dev | 1 | PENDING | | | | | | |
| Nexus, iteration 1 | `fde5abc` | dev | 1 | PENDING | | | | | | |
| **After (frozen)** | PENDING | all 10 | 3 | PENDING | | | | | | |

Iteration 1 changed two things, both stated as general rules:

- It defined "personal details" as identifiers and secrets, and said to judge what is asked, not which words appear.
- It kept notes short.

One clause ("neither is asking them to bring a card to an in-person visit") was prompted by a dev-set call (the doctor call). That makes it the kind of edit the hold-out exists to check.

## Per model (frozen prompt) — PENDING

## Hold-out — PENDING

## Summaries (gpt-6.3-astra) — PENDING

## Expectation changes

None so far.

## The Nexus usage cap (a product finding, not just a test limit) — PENDING numbers

At 14:55 UTC the first Nexus smoke call returned HTTP 429 `usage_limit_reached`: "Your Nexus plan's rolling 5-hour usage cap has been reached. It resets on December 15, 2026 at 3:59 PM UTC." The key is the dedicated app key, `scam-check-app`. The in-call check (#21) is assigned to Nexus `auto`. A rolling cap that test traffic can exhaust would silently take the scam check down for real users.

## #4 verdict — PENDING

## Not measured

- Real transcription errors in the input (slice 04's numbers).
- Calls longer than 10 lines.
- French and Spanish.
- Latency from Vercel's region rather than this machine.
