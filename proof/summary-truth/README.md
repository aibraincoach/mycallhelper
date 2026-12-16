# Slice 19: the summary tells the truth (#75, #76, #78, #85)

Baseline: `origin/main` at `032e024`. Spec: `tests/39-summary-truth.spec.ts` (browser,
12 cases) and `tests/39-summary-truth-logic.spec.ts` (pure rules, 6 cases).
Each browser case is captured at 1280 and 360 before its assertions, so the
same spec run on main records what was wrong.

- `before/`: captures from main. `before.txt` lists which cases failed there, and why.
- `after/`: captures from this branch, where every case passes.

## What was wrong on main, and what is fixed

| Issue | On main (`before.txt`) | On this branch |
|---|---|---|
| #75 bank to-do | A Scam warning with no model to-dos shows no "What to do next" at all, and neither does a failed summary or an old record. With 5 model items, all 5 show. | "If you gave out any information, call your bank using the number on your card." comes first, as a real checkbox that survives a reload. It shows with a failed summary and on old records. A copy from the model isn't repeated. At most 3 generated items follow. It is absent on Be careful, No warning signs and false alarms. |
| #76 Read aloud | The button stays on "Stop reading" after the speech `end` and `error` events. The warning signs are not read. | Back to "Read aloud" on end, error or cancel. Reads title, verdict, about, each warning sign (quote: reason), then to-dos. Leaving the page stops speech: that already worked on main and is kept. |
| #78 warning signs | An in-call STOP plus a summary that says `ok` shows Scam warning with **no** warning signs. A made-up summary quote is shown. | Summary reasons whose quote isn't in the call text are dropped (`isVerbatimQuote`, the in-call rule, unchanged). If none remain on a warning, the in-call reasons are kept. |
| #85 false alarm | A dismissed STOP shows "Scam warning." on the summary and in the list. | Shown as Be careful: the list says "Be careful", and the card has the heading "You said this warning was a false alarm." with "Some things in this call were warning signs. See below." The signs heard before the press stay listed, and there is no bank to-do. A STOP that is dismissed and then raised again by a fresh sign stays a Scam warning. |

## How it is built

- `lib/summary/display.ts`: `shownVerdict`, `verdictCopy` and `todoItems` decide what
  is shown, at read time. They are used by the summary card, the list row, read-aloud
  and the helper email (`send-from-call.ts` sends the shown verdict). The stored
  verdict is not rewritten, so old calls need no migration. If the PM changes the
  false-alarm display, only these functions and their tests change.
- `lib/listening/level.ts`: `callOutcome` decides what is stored at call end.
  `falseAlarm` is true only if a dismissal happened and the level is still calm at
  the end. `reasonsAtDismiss` keeps the signs on screen at the press, because later
  replies replace `reasons`.
- `lib/db.ts`: `keptReasons` is used by `applySummary`.
- `lib/call/read-aloud.ts`: an `onDone` callback fires once on end, error or cancel.
  `CallScreen` ignores a late event from an earlier, cancelled reading.

## Test changes

- Fixtures that seeded a bank to-do by hand on a Scam warning (`29`, `30`, `31`, and the
  stop call in `35`) now seed none and rely on the app. Careful fixtures are unchanged.
- `29`: the speech stub now really installs (`Object.defineProperty`; a plain
  assignment left Chromium's real engine in place). Without it, the button could reset
  before the test looked.

## Not measured

How many honest quotes the verbatim filter drops on real summary output. The
saved summary run (`measure/results/05-runs/08-summary-*.json`) has no runs, and
producing new ones needs paid calls. The filter is the in-call check's own rule,
used unchanged.

## Test suite

`npm-test.txt`: 419 passed, 2 skipped, 1 failed. The failure was the old wave C
assertion that a STOP dismissed and then raised again is stored as a false alarm.
R4 changes that rule, so the assertion is updated; that file now passes 5/5.

Re-captured on purpose: `proof/design-port/wave-7/app-summary-stop-*.png` (4 files).
The stop fixture no longer seeds a first-person bank line, so the app's bank to-do
shows first. Other proof folders the suite rewrote were reverted.
