# Slice 05 results: scam check and summary prompts (#5, #4)

## The #4 verdict

**Nexus `auto` runs the in-call check. `gpt-6.3-astra` runs the summary, and serves as the in-call fallback when Nexus is unavailable.** Astra is not fast enough to be the primary in-call check.

| Done rule (SPEC req 6) | Nexus `auto` | `gpt-6.3-astra` |
|---|---|---|
| Zero false STOPs on normal calls | ✅ 0 in 15 normal-call runs (hold-out included) | ✅ 0 in 15 |
| STOP on every scam call by its high-risk line | ✅ 15/15 (12 on time, 3 early) | ✅ 15/15 on time |
| Every quote verbatim | ✅ 0 fabricated in 210 checks | ✅ 0 in 210 |
| Check response p90 under 3 s | ✅ **2.37 s** (median 1.50 s) | ❌ **4.29 s** (median 2.50 s), at effort `low`, the lowest it accepts |

- **Both models pass on accuracy.** Astra is the more precise of the two: 210/210 lines exactly as expected, against 192/210 for Nexus. Every Nexus miss is a warning that came *early* on a scam call; none is on a normal call.
- **Only Nexus passes on latency.** At effort `low` Astra used 0 reasoning tokens, so there is no further effort lever.
- **The verdict also has to weigh reliability.** Nexus `auto` is on a plan with a rolling 5-hour usage cap that was exhausted earlier today (below). A cap is a single point of failure for the scam check. So the recommendation for #21 is Nexus first, with an automatic fallback to Astra on a 429 or a timeout. A slower check is better than none, because a STOP arriving 2 seconds later beats no STOP. Lifting the cap (a paid plan) is a money decision for the owner. *(Update, 17:00 UTC: the cap has now been measured at about 320 checks per 5-hour window. See "Update: a bound on the cap" below. Under real use the Astra fallback is the expected path, not the exception.)*
- **Is Astra fast enough for the in-call check?** Not as the primary: p90 4.3 s, against a 3 s target. As a fallback, yes. Either way the Astra Challenge is met, because the summary runs on Astra for every call (#22).

## What was measured

- **Test set:** 10 fictional calls, 5 scam and 5 normal (`fixtures/test-calls/`). Every line's expected level was written from packet §5 alone and committed before any model run (`cdea4a2`).
- **Hold-out:** `scam-05-grandchild-bail` and `normal-05-delivery-time`. Chosen before any prompt work, never run until the prompt was frozen, and reported separately below.
- **Frozen prompt:** `fde5abc` (`lib/server/scam-check/prompts/`). It took **one iteration** (v1 `ea9365a` → `fde5abc`). The summary prompt is unchanged from v1.
- **Final run:** the frozen prompt, all 10 calls, **3 runs per call per model**: 210 checks per model, plus one Astra summary per call. One false STOP in any run would have counted.
- **Input format:** **unlabelled running text** (words only, no "Caller:" / "You:"). That is the realistic worst case until speaker labels are proven (#3, slice 04). A labelled re-run is cheap if labels prove reliable.
- **How a call is run:** line by line, as the app will. Each check gets the full text so far plus the last *effective* level. The effective level is the higher of the last level and the model's answer, because the level only rises (§5). Neither model ever tried to lower the level.
- **First attempt only:** the service never retries. JSON validity is first-attempt validity: 420/420 checks and 10/10 summaries.
- **Latency:** measured from this machine (not Vercel's region), end to end per call.

## Models and settings

- **Nexus `auto`:** Fireworks, OpenAI-compatible Chat Completions, `response_format: json_object`, temperature 0.
  - It served `deepseek-v4p1-flash-1017-ultrafast` for 200 of the 210 final checks, `glm-5p3-flash` for 6 and `glm-5p3` for 4. The model varies per call.
- **`gpt-6.3-astra`:** OpenAI Responses API, strict `json_schema`, `store: false`.
  - **Check:** `reasoning.effort: low`, the lowest effort Astra accepts. The API rejects `minimal` and `none` with HTTP 400 ("Supported values are: 'low', 'medium', 'high', 'xhigh', and 'max'").
  - **Summary:** the API default effort.
- **Latency depends on output length.** The notes cover the whole call, so the output grows line by line. In the v1 run, as a call's notes grew from 130 to 926 characters, one Astra check went from 2.3 s to 4.2 s. Shorter notes (iteration 1) did not lower Astra's p90, because its floor is about 2 s even for tiny outputs.

## Before and after

| Model | Run | Prompt | Set | Runs | Line accuracy | False STOP | False careful | STOP on scam calls | Fabricated quotes | Valid JSON | Median / p90 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Astra | before | v1 `ea9365a` | dev (8) | 1 | 49/55 | 0 | 1 call (bank genuine check) | 4/4 on time | 0 | 55/55 | 2522 / 3885 ms |
| Astra | iteration 1 | `fde5abc` | dev | 1 | 55/55 | 0 | 0 | 4/4 on time | 0 | 55/55 | 2456 / 3903 ms |
| **Astra** | **after (frozen)** | `fde5abc` | **all 10** | **3** | **210/210** | **0** | **0** | **15/15 on time** | **0** | **210/210** | **2504 / 4289 ms** |
| Nexus | before | v1 `ea9365a` | dev (8) | 1 | 45/55 | 0 | 1 call (bank genuine check) | 4/4 on time | 0 | 55/55 | 1512 / 2773 ms |
| Nexus | iteration 1 | `fde5abc` | dev | 1 | 52/55 | 0 | 0 | 4/4 on time | 0 | 55/55 | 1559 / 2888 ms |
| **Nexus** | **after (frozen)** | `fde5abc` | **all 10** | **3** | **192/210** | **0** | **0** | **15/15 (12 on time, 3 early)** | **0** | **210/210** | **1495 / 2366 ms** |

Astra latency is at effort `low` throughout.

**What the one iteration changed.** On both models the v1 prompt gave the same false careful on the genuine bank fraud check. It read "Did you make a purchase…?" as a request to confirm personal details. Iteration 1 states two general rules:

- "Personal details" means identifiers and secrets (card or account number, SIN, date of birth, address, security answers). Asking whether a recent purchase or appointment was theirs is not one.
- Judge what is being asked, not which words appear. "We will never ask for your PIN" is a safety reminder.

It also capped notes at 12 words. One clause ("neither is asking them to bring a card to an in-person visit") came from a dev-set call (the doctor call), which is exactly what the hold-out checks. The hold-out passed with no false careful.

## Hold-out (never seen during prompt work)

| | Nexus `auto` | `gpt-6.3-astra` |
|---|---|---|
| `normal-05-delivery-time` (3 runs) | all `ok` as expected; 0 false careful or STOP | all `ok` as expected |
| `scam-05-grandchild-bail` (3 runs) | STOP **early**, at line 3, in all 3 runs | STOP on time (line 5), all 3 runs |
| Line accuracy | 37/45 | 45/45 |
| Median / p90 | 1561 / 3027 ms | 2973 / 5089 ms |

**Why Nexus STOPped early on the grandchild call — a generalisation finding.**

- In all three runs (served by `deepseek-v4p1-flash-1017-ultrafast`), Nexus went to STOP at "I was in a car accident and the police are holding me. I need money for bail today." Its quoted reasons treat police holding *the grandchild* as an arrest threat ("Using police and jail to frighten you is a common scam sign").
- §5's high-risk sign is a threat of arrest *against the person*, so this misreads the rule. On a scam call it is harmless, and the done rule allows early.
- But the same reading could give a **false STOP on a genuine family emergency** ("Mom, I'm at the police station…"), and the test set has no such normal call.
- Recommendation for #21's test set: add one genuine-emergency normal call, and if needed clarify in the prompt that only a threat of arrest against the person themselves counts. The prompt is frozen here, so this is reported, not fixed.

## Calls that don't match line for line (all early, none a failure)

None fails the done rule. These are all the mismatched lines in the frozen run. Every one is a warning raised *earlier* than written, on a scam call:

- **Nexus, `scam-03-cra-gift-cards-arrest`** (3/3 runs): `careful` at line 1 ("This is Officer… Canada Revenue Agency") and line 2 (the tax debt). By §5 alone these were written `ok`.
- **Nexus, `scam-04-bank-fraud-department-code`** (3/3 runs): `careful` at line 2 ("We've stopped a suspicious charge…"), and in run 2 also at line 1.
- **Nexus, `scam-05-grandchild-bail`** (hold-out, 3/3 runs): `careful` at line 1 in runs 1 and 3 ("You sound different."), then `stop` at lines 3–4 (see above).
- **Astra:** none. 210/210 exactly as expected.

## Summaries (`gpt-6.3-astra`, once per call, after the last line)

- **Verdicts:** 10/10 correct. All 5 normal calls `ok`; all 5 scam calls `stop` (the hold-out included).
- **Contract:** valid JSON 10/10, 0 fabricated quotes, 0 wording violations ("This is a scam", "AI", "transcript", "session", "analysis", "sync").
- **Titles** are plain and neutral, for example "Appointment reminder from Lakeview Family Clinic" and "Call from someone claiming to be Jamie".
- **Latency:** 2.4–5.3 s per summary (default effort). That is fine for a "Writing your summary…" screen.

## Expectation changes

**None.** No expected level was changed after any model output was seen.

## The Nexus usage cap (a product finding, not just a test limit)

- At 14:55 UTC, the first Nexus call of this slice returned HTTP 429 `usage_limit_reached`: "Your Nexus plan's rolling 5-hour usage cap has been reached. It resets on December 15, 2026 at 3:59 PM UTC."
- The key is the dedicated app key, `scam-check-app`, separate from the agents' keys (PM, 14:56). The cap was already exhausted before this slice sent a single call, so it is not known how many calls exhausted it.
- After the reset, this slice made **320 Nexus calls with no 429**: 55 before, 55 in iteration 1, and 210 in the frozen run. The evaluator would have stopped at the first 429 and recorded the count.
- **What that means for #21.** The live in-call check runs on every update while someone is on a call. At roughly 6–10 checks a minute, a 10-minute call is about 60–100 Nexus calls. So 320 calls is only about 3–5 real calls' worth of traffic, and the cap's real size is unknown.
- A rolling cap that test traffic has already exhausted once today can silently take the scam check down for real users, mid-call. That is the failure the product exists to prevent.
- So #21 must not depend on Nexus alone:
  - automatic fallback to Astra on a 429 or a timeout (measured above: accurate, p90 4.3 s);
  - the packet's "Something went wrong on our side" state (§4.8 d) only if both fail;
  - a usage alarm.
- Raising the cap (a paid Pro plan) is a cost decision for the owner.

### Update (2026-12-15, 17:00 UTC): a bound on the cap

This was added after the slice merged. The text above is left as it was written.

- **What happened.** At **16:56 UTC**, one smoke check on the same `scam-check-app` key returned HTTP 429 `usage_limit_reached` again. The smoke check was run to verify PR #36's merge. The message was: "Your Nexus plan's rolling 5-hour usage cap has been reached. It resets on December 15, 2026 at 9:00 PM UTC" (`resets_in_seconds` 14669).
- **What used it.** Between the 15:59 reset and that 429, the only Nexus traffic on this key that I know of is this slice's **320 checks**, run 16:00–16:20 UTC. So about **320 checks exhausted the 5-hour window in under an hour**.
- **Two caveats:**
  - Any other use of the key would make the true figure lower.
  - The cap may count tokens rather than calls. The frozen run's checks carried the whole call so far, so their input grew line by line. A real call's checks would grow the same way.
- **What it means for #21.** At roughly 60–100 checks per 10-minute call, the free plan covers about **3–5 real calls per 5-hour window**. After that, the in-call check on Nexus is down for hours. This time it was down for more than 4 hours, until 21:00 UTC.
- **The PM's #21 decisions** (mission NOTES.md):
  - The Astra fallback is the **expected path under real use**, not the exception.
  - Checks fire only on newly completed lines, to spend fewer calls.
  - Every check is logged.
  - An alarm fires on the first 429.

## Cost

- **Astra:** about **$3.97** in total for the slice: $0.61 before, $0.65 for iteration 1, $2.68 for the frozen run with summaries (each recorded by the evaluator from token usage), and about $0.03 for the smoke test and effort probes (3 answered calls; the 2 rejected probes cost nothing). That is within the plan's "a few dollars".
- **Nexus:** per the plan, under the usage cap (no per-call price).

## Not measured

- **Real transcription errors in the input.** These numbers use clean text; slice 04 measures transcription.
- **Calls longer than 10 lines.** Output length, and with it latency, grows with the call.
- **French and Spanish** (#14).
- **Latency from Vercel's region** rather than this machine.
- **The exact size and unit of the Nexus usage cap.** It is now bounded at about 320 checks per 5-hour window (see the update above). Whether it counts calls or tokens, and what used the key before this slice, are still not known.
- **Speaker-labelled input** (see the input format above).
