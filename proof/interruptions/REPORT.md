# Slice 40D: interruptions and a bad network during a call (issue 144)

Section A ran on main `f514ca9` with `tests/60-interruptions.spec.ts`: Chromium, 390×844, the scripted
source, a routed `/api/check` and a routed summary. **Zero paid calls.** No app code changed.
Section B (real phones) has a script, [PHONE-SCRIPT.md](PHONE-SCRIPT.md), and no results yet.

Pass rule (PLAN-40D.md): **P1** never silent (a problem shown within 10 s); **P2** notes never lost;
**P3** it recovers, or Try again works on the same call; **P4** a STOP or Be careful on screen stays.

Measured numbers are in [measured/](measured/) (one JSON per case); captures are next to this file.

## Section A: Playwright (N1–N11)

| id | Case | Result | P1 | P2 | P3 | P4 | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|
| N1 | Offline 10 s mid-call, then back | **Pass** (see note 1) | ✓ problem in 114 ms | ✓ | ✓ (scripted path only) cleared by itself in 0.2 s, STOP reached, same call | ✓ Be careful stayed | `n1-offline.png`, `n1-back-online.png` | — |
| N2 | Check answers 500 ×3, then ok | **Pass** | ✓ d in 12 ms (first failure; no silent retry on main) | ✓ | ✓ cleared by itself 7.6 s later | ✓ | `n2-server-error.png`, `n2-recovered.png` | — |
| N3 | A check hangs 30 s | **Fail** | ✗ STOP-worthy line → STOP after **29.6 s**, nothing shown meanwhile | ✓ | ✓ once the hung check returns | ✓ | `n3-after-hang.png`, `measured/n3.json` | issue 147 |
| N4 | Same line completed twice | **Pass** | — | ✓ 5 notes, no duplicates | — | ✓ levels ok → careful → stop, once each; 1 helper email; 4 checks | `n4-same-line-twice.png` | — |
| N5 | Secret route 503, then 500, at the start | **Pass** | ✓ d; "I can hear the call." hidden | — | ✓ Try again asks for a new secret (2 requests), d again | — | `n5-secret-failed.png` | — |
| N6 | Page hidden → visible | **Pass** | — | ✓ | ✓ wake lock asked again (1 → 2), checking carries on | ✓ | `n6-visible-again.png` | — |
| N7 | Reload after five lines | **Pass** (see note 2) | ✓ | ✓ 5 notes restored | ✓ same call | ✓ STOP back (re-checked) in 8 ms | `n7-just-after-reload.png`, `n7-after-reload.png` | — |
| N8 | Back 3 days later, call still active | **Fail** | ✗ resumes as live: "I can hear the call.", timer **4320:01**, the recording reminder | ✓ | ✗ nothing offers to end the old call | — | `n8-three-days-later.png` | issue 148 |
| N9 | Tab closed mid-call, reopen | **Fail** | ✓ no ghost listening | ✓ words on "Everything that was said" | — | ✗ the call reached **Be careful**; the row ("✓ No warning signs") and the call page ("No warning signs.") say calm | `n9-my-calls.png`, `n9-the-call.png`, `n9-everything-said.png` | issue 146 |
| N10 | Back button mid-call | **Pass** (see note 3) | ✓ My calls shows; no listening pill | ✓ | ✓ Start listening resumes the same call with its notes | — | `n10-after-back.png` | — |
| N11a | Double tap "I hung up" (40 ms) | **Pass** | — | ✓ | — | — | 1 summary request, 1 call, hungUp saved; `n11-hung-up-summary.png` | — |
| N11b | Double tap "False alarm" (40 ms) | **Pass** | — | ✓ one false-alarm note | — | — | `n11-false-alarm.png` | — |

**3 of 12 fail (N3, N8, N9).** Each is `test.fail` in the spec, so the suite stays green; the mark
cites its issue.

### Notes

1. **N1, which card.** The plan expects c ("I've lost the internet connection"). On the scripted
   source the check's own failure shows **d** ("Something went wrong on our side"): check-client has
   one failure callback and never looks at `navigator.onLine`. On a real call, listen.ts's `offline`
   handler shows c first. Playwright can't run that path without WebRTC; D4 covers it.
   Also, Playwright still answers routed requests while the context is offline (probed). So while
   offline, the test aborts the routed check, which is what a browser's fetch does.
2. **N7.** STOP returns because the saved text is checked again at once. The level itself is not
   saved mid-call (the root of N9). So if that first check after a reload fails (offline, a server
   error), the screen shows calm with problem d instead of STOP. Not tested; it would fail P4.
3. **N10.** Back leaves listening, stops the microphone and shows My calls. Nothing says the call
   is unfinished. The active call is kept, so Start listening carries on the same call. Not silent
   loss, because the screen no longer claims to listen. But the user isn't asked either.

### Session dropped while online: issue 150 (corrected; proven by the PR 145 review)

*Corrected: the first draft of this paragraph had c and d the wrong way round.*

The session drops while the phone is still online (Wi-Fi to mobile data): listen.ts reports **d**
(source "listen"). A failing check then set `problemSourceRef` to "check" without changing the card.
When a later check succeeded, `onRecovered` cleared it (it clears only d), so the screen went back to
Be careful and "I can hear the call." while the transcription session was dead: **silent loss**.
Offline, the session reports **c**, which `onRecovered` never clears, so c stays (correctly).
Fixed in slice 42b: a separate session-problem flag; only a reconnect clears a session problem.
Tests: `tests/61-interruption-fixes.spec.ts`, "issue 150" (d and c). Reviewer's repro:
`slices/40-design-audit-arshan-adili/review/r145-recover-*.png`.

## Section B: real phones (D1–D7)

Not run yet. The script is [PHONE-SCRIPT.md](PHONE-SCRIPT.md), for a person, about 20 minutes. Fill in
one row per device.

| id | Case | Device / OS / browser | P1 | P2 | P3 | P4 | Evidence | Issue |
|---|---|---|---|---|---|---|---|---|
| D1 | Screen locks | | | | | | | |
| D2 | App to background 30 s | | | | | | | |
| D3 | Incoming call / banner | | | | | | | |
| D4 | Wi-Fi → mobile data | | | | | | | |
| D5 | Low Power Mode | | | | | | | |
| D6 | Control Center 10 s | | | | | | | |
| D7 | Speakerphone call on the same phone | | | | | | | |

## Filed issues (label `robustness`, refer to issue 144)

### Issue 147 (40D-N3): A hung check blocks every later check, so STOP can come 30 s late with nothing shown

- **Steps:** listening, the caller says one line; the check for it takes 30 s to answer (slow network
  or a slow provider). Meanwhile the caller says "Install AnyDesk… read me the code we just texted you."
- **Expected (P1):** STOP within 10 s, or a problem card saying advice has stalled.
- **Actual:** STOP showed **29.6 s** after the STOP-worthy line. Nothing on screen changed in between,
  and the hearing line said "I can hear the call." the whole time.
- **Why:** `lib/listening/check-client.ts` allows one request in flight and its fetch has no timeout,
  so every later check waits for the hung one.
- **Evidence:** `tests/60-interruptions.spec.ts` N3, `proof/interruptions/n3-after-hang.png`,
  `proof/interruptions/measured/n3.json`.

### Issue 148 (40D-N8): A call left active days ago reopens as a live call

- **Steps:** a call is left on the listening screen (tab kept, browser restored) and the person opens
  listening again 3 days later.
- **Expected (P1/P3):** the old call ends, or the app offers to end it; nothing pretends to be live.
- **Actual:** the same call resumes. The timer shows **4320:01**, "I can hear the call." and the
  recording reminder show, and its old note is on screen. Nothing mentions it is 3 days old.
- **Why:** `openCall` in `app/listening/ListeningScreen.tsx` resumes whatever `mch.activeCall` names,
  however old.
- **Evidence:** N8, `proof/interruptions/n8-three-days-later.png`.

### Issue 146 (40D-N9): A call whose tab closed at Be careful is saved and shown as "No warning signs."

- **Steps:** listening, Be careful shows; the tab is closed (or the browser killed). Open the app again.
- **Expected (P2/P4):** My calls and the call show the warning the call reached.
- **Actual:** the words and the notes are saved. But the row's label and the call page say
  **"No warning signs. Nothing in this call looked like a scam."** The call page also says
  "I couldn't write a summary", which is true, since no summary ran.
- **Why:** the in-call level is written (`setCallOutcome`) only when listening ends
  (`endListening`), never as it rises, so a call cut off mid-way keeps the starting "ok".
- **Evidence:** N9, `proof/interruptions/n9-my-calls.png`, `n9-the-call.png`, `n9-everything-said.png`.

## Spend

Section A: $0 (no paid route reached; OpenAI and Fireworks are blocked in every test, and the secret
never succeeds). Section B: not run.
