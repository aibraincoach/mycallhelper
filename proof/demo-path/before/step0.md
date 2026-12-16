# Slice 16 step 0: reproduce the /demo stall (#80) on main fd4ed72

Result: runs 1-3 did not show the stall, and I reported that to the planner and PM. Run 4 (below) did reproduce it: the same setup as run 1, with a context recorder.

## Runs (a throwaway probe spec, not committed: direct visit to /mycallhelper/demo, no press, observed at 2/10/20 s; AudioContext states recorded via an init-script wrapper)

1. Headless Chromium, flag line removed from test 37 (no env). Playwright's Chromium already launches with --autoplay-policy=no-user-gesture-required by default, so removing the line in test 37 changes nothing. The listening screen shows; test 37's two failures were only a 502 (no keys).
   t=2s {"url":"/mycallhelper/listening?demoSample=1","listening":true,"pill":null,"hearing":"hearing","problem":false,"text":"My calls Smallest text Bigger text High contrast: Off Listening to your call I can hear the call. No warning signs so far I'm listening. Talk as you normally would. Hang up 
   t=10s {"url":"/mycallhelper/listening?demoSample=1","listening":true,"pill":null,"hearing":"hearing","problem":false,"text":"My calls Smallest text Bigger text High contrast: Off Listening to your call I can hear the call. No warning signs so far I'm listening. Talk as you normally would. Hang up
   t=20s {"url":"/mycallhelper/listening?demoSample=1","listening":true,"pill":null,"hearing":"hearing","problem":false,"text":"My calls Smallest text Bigger text High contrast: Off Listening to your call I can hear the call. No warning signs so far I'm listening. Talk as you normally would. Hang up
   api calls: ["GET /mycallhelper/api/session"]

2. Headless Chromium, --autoplay-policy=user-gesture-required, keys loaded:
   t=2s {"url":"/mycallhelper/demo","listening":false,"pill":null,"hearing":null,"problem":false,"ctx":[],"sampleDemo":null,"text":"My calls Smallest text Bigger text High contrast: Off"}
   t=10s {"url":"/mycallhelper/listening","listening":true,"pill":"Sample call · Sample · 00:03","hearing":"hearing","problem":false,"ctx":["created:running","created:running","running","running","closed","created:running","running"],"sampleDemo":true,"text":"Sample call · 00:03 Stop listening Sm
   t=20s {"url":"/mycallhelper/listening","listening":true,"pill":"Sample call · Sample · 00:13","hearing":"hearing","problem":false,"ctx":["created:running","created:running","running","running","closed","created:running","running"],"sampleDemo":true,"text":"Sample call · 00:13 Stop listening Sm
   api calls: ["GET /mycallhelper/api/session","POST /mycallhelper/api/transcription/secret","POST /mycallhelper/api/check","POST /mycallhelper/api/check","POST /mycallhelper/api/check","POST /mycallhelper/api/check","POST /mycallhelper/api/check","POST /mycallhelper/api/check"]
   This run reached real paid routes (1 transcription secret + 6 /api/check, about 20 s of sample audio). That was unplanned; later probes block them.

3. HEADED Chromium (xvfb-run), --autoplay-policy=user-gesture-required, paid routes blocked:
   t=2s {"url":"/mycallhelper/demo","listening":false,"pill":null,"hearing":null,"problem":false,"ctx":[],"sampleDemo":null,"text":"My calls Smallest text Bigger text High contrast: Off"}
   t=10s {"url":"/mycallhelper/listening","listening":true,"pill":"Sample call · Sample · 00:04","hearing":"hearing","problem":false,"ctx":["created:running","created:running","running","running","closed"],"sampleDemo":true,"text":"Sample call · 00:04 Stop listening Smallest text Bigger text High
   t=20s {"url":"/mycallhelper/listening","listening":true,"pill":"Sample call · Sample · 00:14","hearing":"hearing","problem":false,"ctx":["created:running","created:running","running","running","closed"],"sampleDemo":true,"text":"Sample call · 00:14 Stop listening Smallest text Bigger text High
   api calls: ["GET /mycallhelper/api/session","POST /mycallhelper/api/transcription/secret"]

## Reading
In every run, AudioContext is created with state 'running' and no press, /demo redirects to /listening, and the sample plays (run 2 reached Be careful). SPEC item 1 (the context stays suspended without a press, so openDemoSampleCall never returns) is not what Chromium does here.

Not checked: Safari, iPad Safari, Firefox, real desktop Chrome with a fresh profile. WebKit and Firefox are not installed for Playwright on this machine, and I did not install them. Safari is the engine most likely to keep a context suspended without a press.

Items 2-6 of the SPEC (unbounded loop, test flag, no level proof, #81 sample/real-call mixing, reload) are code facts and do not depend on this reproduction.

## Run 4 (planner's request): run 1's exact setup (headless, Playwright default flags, no keys) with the context recorder and paid routes blocked
   t=2s {"url":"/mycallhelper/listening?demoSample=1","listening":true,"pill":null,"hearing":"hearing","problem":false,"ctx":["created:suspended","created:suspended"],"sampleDemo":null,"text":"My calls Smallest text Bigger text High contrast: Off Listening to your call I can hear the call. No warnin
   t=10s {"url":"/mycallhelper/listening?demoSample=1","listening":true,"pill":null,"hearing":"hearing","problem":false,"ctx":["created:suspended","created:suspended"],"sampleDemo":null,"text":"My calls Smallest text Bigger text High contrast: Off Listening to your call I can hear the call. No warni
   t=20s {"url":"/mycallhelper/listening?demoSample=1","listening":true,"pill":null,"hearing":"hearing","problem":false,"ctx":["created:suspended","created:suspended"],"sampleDemo":null,"text":"My calls Smallest text Bigger text High contrast: Off Listening to your call I can hear the call. No warni
   api calls: ["GET /mycallhelper/api/session"]

LOCAL REPRO: both AudioContexts are created 'suspended' and never resume. openDemoSampleCall never returns: ?demoSample=1 is never stripped, no Sample call pill, no timer, only /api/session called. This matches the owner's real Chrome on the live site (PM, 18:10Z). Runs 2 and 3 (with --autoplay-policy=user-gesture-required, an explicit flag that overrides Playwright's default) started 'running'. So the suspended state depends on launch flags. The tests for slice 16 Part B will hold the context suspended with an init-script wrapper rather than rely on flags.
