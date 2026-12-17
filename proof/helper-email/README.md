# Slice 18: what the helper email says (#73, #74)

`before/` was captured on main (e89035f) and `after/` on this branch, both by
`tests/44-helper-email-content.spec.ts` with `EMAIL_PROOF_DIR` set. Each holds:
- `stop-posted-body.json`: what the app posts at STOP (the address is replaced)
- `stop-email.txt`: the email the server composes from that body
- `stop-why-on-screen.txt`: the reason the STOP panel was showing at that moment

## Before (main): the STOP email said the call was fine
```
Subject: Sarah may have had a scam call

Call time: Dec 16, 2026, 12:32 PM

No warning signs. Nothing in this call looked like a scam.

You may want to call them.
```
The posted verdict was `ok` with no reasons, the subject used the helper's own name, and the time
was the server's, with no zone.

## After
```
Subject: A possible scam call. Please check in.

The person who added you as their helper on My Call Helper had a phone call that sounded like a scam.

Call time: Dec 16, 2026, 12:36 PM MST

Scam warning. This call sounded like a scam.

"Read me the code we just texted you"
That code unlocks your account. Keep it private.

You may want to call them.
```
(MST is the test browser's zone. The browser sends its IANA zone, and the server formats with
`en-US` in that zone. An unknown or missing zone becomes UTC, labelled "UTC".)

A calm call (`ok`) uses the subject "A call summary from My Call Helper" and the opening "... shared a
call summary.", with no reasons and no "You may want to call them." The exact texts for stop,
careful and ok are pinned in `tests/31-helper-email-compose.spec.ts`.

In the app, STOP now reads "I emailed Sarah at 11:36." The summary keeps "Emailed to Sarah at 11:36".
