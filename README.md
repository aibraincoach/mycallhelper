# My Call Helper

A call helper for older adults in the **US and Canada**.

Put a phone call on speakerphone and My Call Helper:

- **Listens along** and writes **live notes in large type**, so nothing said on the call gets lost.
- **Warns about scams** as they happen — a pinned **STOP** when the conversation hits a known scam pattern, plus **what to do now**.
- **Keeps call history**, so past calls and their notes can be reviewed later.

Part of [Anti-Scam Tools](https://antiscamtools.tech).

The product spec (screens, copy, behaviour, data) is in [docs/build-packet.md](docs/build-packet.md). Work is tracked as GitHub issues.

---

Built during the **Fireworks Ultra-Fast Buildathon** (started Dec 14, 2026); all code written during the event.

AI disclosure: built with AI coding agents (Claude Code via Fireworks Nexus).

## Setup

1. Clone the repo and install dependencies:

   ```bash
   git clone https://github.com/aibraincoach/mycallhelper.git
   cd mycallhelper
   npm install
   ```

2. Set these environment variables (names only; use your own values, never commit them):

   - `OPENAI_API_KEY` — gpt-6.3-astra (call summary) and gpt-live-transcribe (realtime transcription)
   - `NEXUS_API_KEY` — Fireworks Nexus `auto` (in-call scam check)
   - `RESEND_API_KEY` — production alarm email when Nexus rate-limits (deploy only)
   - `SESSION_SECRET` — signs browser session tokens for paid API routes (transcription secret, in-call check, summary)

3. Run the dev server (port **3100**; the app is served under `/mycallhelper`):

   ```bash
   npm run dev
   ```

   Open [http://127.0.0.1:3100/mycallhelper](http://127.0.0.1:3100/mycallhelper).

4. Run tests:

   ```bash
   npm test
   ```

   Playwright starts its own dev server with a test `SESSION_SECRET` when one is not set.

## Demo

**Live app**

- [https://www.antiscamtools.tech/mycallhelper](https://www.antiscamtools.tech/mycallhelper) (hub)
- [https://mycallhelper.vercel.app/mycallhelper](https://mycallhelper.vercel.app/mycallhelper) (Vercel)

**Packet §9 sample call (no microphone)** — not on production yet

- Planned URL: [https://www.antiscamtools.tech/mycallhelper/demo](https://www.antiscamtools.tech/mycallhelper/demo) ([PR #64](https://github.com/aibraincoach/mycallhelper/pull/64)).

**How to try it today (live app)**

1. Open a live app link above. On first visit, choose **Skip for now** on Welcome (or add a helper name/email if you like).
2. On **My calls**, tap **Start listening** and allow the microphone — put a call on speakerphone (live transcription, hearing line, careful/STOP, summary).
3. Data stays in the browser (**IndexedDB**).

**After PR #64 merges (§9 sample, no mic)**

1. Open `/mycallhelper/demo`, or on **My calls** (empty history) use **Try a sample call** — committed §9 audio through the real listening → summary path with no room speaker audio.

**Owner TODO (submission assets)**

- Demo video walkthrough
- Fireworks Nexus dashboard screenshot

## What we measured

Numbers below are copied verbatim from committed result files in this repo (paths in parentheses).

### Live transcription delay (slice 04, issue #3)

On the packet §9 sample (`fixtures/sample-call`), streamed in real time with a 600 ms commit policy: **completed-text delay p90 1.30 s** (2.0 s target). See [`measure/results/04-transcription-delay.md`](measure/results/04-transcription-delay.md) and [`measure/results/04-transcription-runs-policy-600.txt`](measure/results/04-transcription-runs-policy-600.txt).

### In-call scam check and summary prompts (slice 05, issues #4–#5)

Frozen prompt, 10 fictional calls, 3 runs per model (210 checks each). Nexus `auto` meets the **p90 under 3 s** check target (**2.37 s** median **1.50 s**); gpt-6.3-astra does not as primary (**4.29 s** p90, median **2.50 s**) but passes accuracy and runs every after-call summary. Production uses **Nexus first**; on **any** Nexus failure (429, timeout, 5xx, network error, invalid JSON, contract failure) the in-call check **falls back to Astra** (`lib/server/scam-check/check-with-fallback.ts`). See [`measure/results/05-check-prompts.md`](measure/results/05-check-prompts.md).

### §9 sample end-to-end UI timing (slice 14 listening proof)

Three Playwright runs of the §9 script through the real listening UI (`measure/listening-07c-check.measure.ts`):

| Scenario | Be careful UI (median, from listen start) | STOP UI (median, from listen start) | Source |
| --- | --- | --- | --- |
| Stubbed: Nexus answers in 2 s | 11.4 s (11 442 ms) | 18.3 s (18 325 ms) | [`proof/readme-11/measure-nexus-2s-summary.json`](proof/readme-11/measure-nexus-2s-summary.json) |
| Live: Nexus 429, Astra fallback | 11.5 s (11 472 ms) | 21.9 s (21 891 ms) | [`proof/readme-11/measure-07c-summary.txt`](proof/readme-11/measure-07c-summary.txt) |
| Stubbed: Nexus 429, Astra answers in 3 s | 12.0 s (11 962 ms) | 20.8 s (20 848 ms) | [`proof/readme-11/slice-14-e2e-nexus429-summary.txt`](proof/readme-11/slice-14-e2e-nexus429-summary.txt) |

Aggregated JSON for the stub-429 mode: [`proof/readme-11/measure-nexus429-astra3s-summary.json`](proof/readme-11/measure-nexus429-astra3s-summary.json). Citation index: [`proof/readme-11/README.md`](proof/readme-11/README.md).

## Tech stack

- **Next.js 15** (App Router), React 19, TypeScript — hosted on **Vercel** under `/mycallhelper`.
- **IndexedDB** for calls, helper, and settings (no account login).
- **gpt-live-transcribe** over **WebRTC** for live transcription (`lib/transcription/session.ts`).
- **Fireworks Nexus `auto`** for the in-call scam check, with **gpt-6.3-astra** fallback when Nexus fails for any reason (`lib/server/scam-check/check-with-fallback.ts`).
- **gpt-6.3-astra** (OpenAI Responses API) for the after-call summary (`lib/server/scam-check/service.ts`).
- **Deploy gate** on paid routes: same-origin check, sliding-window rate limits, HMAC session tokens (`lib/server/deploy-gate/`).

## License

[MIT](LICENSE)