# Live smoke on the deployed app (issue 229)

- URL: https://www.antiscamtools.tech/mycallhelper
- When: 2026-12-19T08:46:52.945Z
- Command: `env -u OPENAI_API_KEY -u NEXUS_API_KEY -u RESEND_API_KEY node measure/live-smoke.mjs` (keys unset; the deployed app makes its own Nexus calls)
- Result: **PASS**

## Steps

- **welcome**: Welcome shown at /mycallhelper/welcome; Skip for now pressed
- **demo_start**: audio started without a press
- **pill**: Sample · 00:00
- **notes_appeared**: 1 note(s): Caller has only said "Public" so far.
- **first_check**: `{"level":"ok","provider":"nexus-auto","servedModel":"deepseek-v4p1-flash-1214-ultrafast","latencyMs":731,"fellBack":false,"notes":2,"reasons":0}`
- **stop**: STOP shown; I hung up visible
- **hung_up**: navigated to the call screen
- **summary**: `{"status":200,"ok":true,"title":"Call from \"Public Mobile billing\"","verdict":"stop","about":5,"reasons":4,"todo":0,"servedModel":"deepseek-v4p1-flash-1214-ultrafast"}`
- **helper_email_requests**: `0`
- **total_seconds**: `56`

## App API responses

- 1.2s GET /mycallhelper/api/session -> 200
- 2.9s GET /mycallhelper/api/session -> 200
- 6.1s POST /mycallhelper/api/transcription/secret -> 200
- 9.6s POST /mycallhelper/api/check -> 200
- 11.9s POST /mycallhelper/api/check -> 200
- 12.8s POST /mycallhelper/api/check -> 200
- 14.9s POST /mycallhelper/api/check -> 200
- 18.2s POST /mycallhelper/api/check -> 200
- 19.3s POST /mycallhelper/api/check -> 200
- 21.9s POST /mycallhelper/api/check -> 200
- 54.9s POST /mycallhelper/api/summary -> 200

## Console errors
- none

## Page errors
- none

## Failed requests
- none

## Responses 400 or more
- none

## Helper email
- none (no email sent)
