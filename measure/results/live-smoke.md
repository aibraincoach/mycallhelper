# Live smoke on the deployed app (issue 229)

- URL: https://www.antiscamtools.tech/mycallhelper
- When: 2026-12-19T03:15:46.244Z
- Command: `env -u OPENAI_API_KEY -u NEXUS_API_KEY -u RESEND_API_KEY node measure/live-smoke.mjs` (keys unset; the deployed app makes its own Nexus calls)
- Result: **PASS**

## Steps

- **welcome**: Welcome shown at /mycallhelper/welcome; Skip for now pressed
- **demo_start**: audio started without a press
- **pill**: Sample · 00:00
- **notes_appeared**: 1 note(s): Says he is Kevin from Public Mobile billing.
- **first_check**: `{"level":"ok","provider":"nexus-auto","servedModel":"deepseek-v4p1-flash-1214-ultrafast","latencyMs":819,"fellBack":false,"notes":2,"reasons":0}`
- **stop**: STOP shown; I hung up visible
- **hung_up**: navigated to the call screen
- **summary**: `{"status":200,"ok":true,"title":"Call from someone claiming to be Public Mobile billing","verdict":"stop","about":5,"reasons":5,"todo":0,"servedModel":"deepseek-v4p1-flash-1214-ultrafast"}`
- **helper_email_requests**: `0`
- **total_seconds**: `66`

## App API responses

- 0.5s GET /mycallhelper/api/session -> 200
- 2.1s GET /mycallhelper/api/session -> 200
- 4.8s POST /mycallhelper/api/transcription/secret -> 200
- 7.1s POST /mycallhelper/api/check -> 200
- 9.5s POST /mycallhelper/api/check -> 200
- 10.5s POST /mycallhelper/api/check -> 200
- 12.4s POST /mycallhelper/api/check -> 200
- 14.1s POST /mycallhelper/api/check -> 200
- 16.8s POST /mycallhelper/api/check -> 200
- 18.4s POST /mycallhelper/api/check -> 200
- 21.2s POST /mycallhelper/api/check -> 200
- 64.3s POST /mycallhelper/api/summary -> 200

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
