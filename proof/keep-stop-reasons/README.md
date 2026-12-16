# Slice 20: keep the reasons behind the verdict (#97)

Before this fix, when the in-call check reached STOP and the summary rated the call
Be careful with one real, lesser sign, the call showed "Scam warning" but listed
only the lesser sign.

Now, when the in-call verdict is higher than the summary's, `keptReasons`
(`lib/db.ts`) keeps the in-call reasons first. Real summary reasons follow: each
quote must appear word for word in the call text, and none may repeat a quote
already listed (compared ignoring case and punctuation). At most 5 are kept. In
every other case it behaves as before. `applySummary` now passes both verdicts.

| File | What it shows |
|---|---|
| `before.txt` | On main fd4ed72, the new case returns only the summary's reason (1 failed). |
| `after.txt` | 12/12 logic cases pass on this branch. `npm test`: 430 passed, 22 skipped, 0 failed. |
| `after/r97-stop-plus-careful-summary-{1280,360}.png` | The summary lists both signs, the in-call one first, under "Scam warning." |

New tests:
- the #97 case
- the same quote in both (listed once)
- in-call STOP with a summary that says ok
- summary verdict higher or equal (unchanged behaviour)
- the cap of 5, in-call first
- a false alarm
- one browser case

Existing `keptReasons` tests now pass both verdicts.
