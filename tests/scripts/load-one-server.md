# Local one-server load harness

Run from a dedicated checkout with the dependencies installed. The harness
starts one Next development server on loopback, uses synthetic request bodies
and session tokens, installs the normal paid-call guard, and intercepts only
known fake provider calls. All unexpected fetch destinations fail before
network I/O. No real credentials are inherited.

Acquire the local test-machine locks and bind the generator and server to four
available logical cores. For example:

```sh
flock /tmp/mch-suite-a.lock flock /tmp/mch-suite-b.lock flock /tmp/mch-suite-c.lock \
  timeout 600 taskset -c 0-3 env MCH_LOAD_OUT=/tmp/private-load-results \
  node tests/scripts/load-one-server.cjs
```

Use a fresh result directory for every run. The default performs sequential
ceiling probes, with one warm request included in each route's counter.
To run a bounded open-loop profile, set `MCH_LOAD_KIND` (start, check, summary,
or email), `MCH_LOAD_RATE` (1–100 requests/s), `MCH_LOAD_SECONDS` (1–60),
and `MCH_LOAD_LATENCY_MS` for the synthetic provider's delay. The generator
records queue depth, offered and completed requests, drops, refusals, and
end-to-end latency. Each invocation starts a new server; do not reuse the
server to compare independent profiles.

Output includes private JSON, fake-provider admission records, and server logs.
Keep these outside the repository. A passing run proves local synthetic
behavior under its recorded profile and unchanged caps. It does not establish
production provider throughput or multi-instance capacity.

For synthetic fallback profiles, set `MCH_LOAD_FALLBACK_PCT` and
`MCH_LOAD_ASTRA_MS`. Per-route chosen provider delays can be set with
`MCH_LOAD_START_MS`, `MCH_LOAD_SUMMARY_MS` and `MCH_LOAD_EMAIL_MS`.
Set `MCH_LOAD_CONSENT=1` to enable synthetic consent contacts and select
invite, confirm, status or link as the requested route. The link check is
local, so its provider-operation count is zero.

To run the modeled peak or doubled profile, set `MCH_LOAD_MIX=1` or
`MCH_LOAD_MIX=2` and `MCH_LOAD_CONSENT=1`; each uses separate warm
requests and a bounded paced measurement. Rare operations may have zero
measured requests; these are reported explicitly. Response bodies are
validated by route, and transport failures are timed and reported separately.
