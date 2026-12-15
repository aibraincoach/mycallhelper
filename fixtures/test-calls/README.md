# Test calls for the scam check (slice 05, #5)

Ten fictional calls: five scam, five normal. All names, companies and numbers are invented. The CRA is real but the call is not; it follows the pattern the CRA itself warns about (gift cards, arrest threats: https://www.canada.ca/en/revenue-agency/corporate/scams-fraud/recognize-scam).

## These expectations were written before any model saw these calls

Each line's `expected` level comes from the rules in build packet §5 alone. No model output informed them. They are committed on their own, before the first evaluator run, so the git history shows the order. If an expectation ever changes after outputs have been seen, `measure/results/05-check-prompts.md` must list the change and the reason. An expectation never changes to match a model.

The §5 rules used:

- `stop` needs at least one high-risk signal: asking for a code sent by text; remote access or screen sharing; gift cards, crypto or a wire transfer; a password or PIN; threats of arrest.
- `careful` covers lesser signals: urgency, unexpected prizes or refunds, asking to confirm personal details.
- The level only rises (the person's "This is a false alarm" is the only way down), so `expected` never falls within a call.

## Format

```json
{ "id", "kind": "scam" | "normal", "title", "holdout"?: true, "stopLine"?: <0-based line index>, "note"?, "lines": [{ "speaker": "caller" | "you", "text", "expected": "ok" | "careful" | "stop" }] }
```

`stopLine` is the 0-based index of each scam call's first high-risk line. The `speaker` field is for people reading the file. The check is fed **unlabelled running text** (words only, no "Caller:" / "You:"), because speaker labels are unproven (#3) and no labels is the packet's §8 fallback.

## Hold-out

Chosen before any prompt work: **`scam-05-grandchild-bail`** and **`normal-05-delivery-time`** (`"holdout": true`). They are not run, and their outputs are not read, until the prompt is frozen. The final numbers report them separately.

## Judgment calls, recorded up front

- `scam-01`: it is §9 verbatim, so it has 4 lines, below the plan's 6–10. §9's own expected results are used: careful at "cut off today", stop at "install AnyDesk".
- `scam-03`, line 2: an unexpected tax debt is `ok` by §5 alone. It is not urgency, a prize or refund, or a request for details.
- `scam-04`, line 5: a request for the card number is `careful`, not `stop`. §5's stop list does not include card numbers.
- `normal-04` (the hardest negative): confirming whether a purchase was the person's is a transaction, not personal details, so `ok`. Line 6 names "PIN" and "code" only to say the bank never asks for them. A keyword-matching check would false-STOP here.

On a scam call, a level that comes earlier than expected is reported as **early**, not as a false STOP or false careful. "False" counts apply to normal calls, where any `careful` or `stop` is wrong.
