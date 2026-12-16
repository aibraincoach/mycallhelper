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

**Live:**

- [https://www.antiscamtools.tech/mycallhelper](https://www.antiscamtools.tech/mycallhelper) (hub domain)
- [https://mycallhelper.vercel.app/mycallhelper](https://mycallhelper.vercel.app/mycallhelper) (Vercel)

**What you can try today (on `main` as merged):**

- First-visit **Welcome** and optional **helper** contact (name and email).
- **Start a call** from My calls: microphone permission, live transcription (“Everything that was said”), hearing line, and problem screens from the build packet.
- **In-call scam check** runs on the server (Nexus, Astra fallback); the listening screen does not yet show the mockup **Advice** panel (open PR #42).
- **Stop listening** → **Saving…** → **call summary** with verdict, reasons, todos, and full transcript tab (functional slice 08 UI; mockup polish in open PR #46).
- Data stays in the browser (**IndexedDB**). Paid routes require a session token from `GET /api/session` (deploy gate).

**Buildathon submission — still TODO on `main` (tracked in open PRs / issues):**

- My calls **search and history list** (PR [#44](https://github.com/aibraincoach/mycallhelper/pull/44)).
- Listening screen to **mockup** with live advice / STOP panel (PR [#42](https://github.com/aibraincoach/mycallhelper/pull/42)).
- Call summary screen to **§4.7** mockup (Read aloud, delete, disabled email — PR [#46](https://github.com/aibraincoach/mycallhelper/pull/46)).
- **Email summary to helper** (issue #6; button disabled until shipped).
- Launch assets (#13) and **French / Spanish** copy (#14) — see PR [#43](https://github.com/aibraincoach/mycallhelper/pull/43).

## Tech stack

- **Next.js 15** (App Router), React 19, TypeScript — hosted on **Vercel** under `/mycallhelper`.
- **IndexedDB** for calls, helper, and settings (no account login).
- **gpt-live-transcribe** over **WebRTC** for live transcription (`lib/transcription/session.ts`).
- **Fireworks Nexus `auto`** for the in-call scam check, with **gpt-6.3-astra** fallback on Nexus failure (`lib/server/scam-check/check-with-fallback.ts`).
- **gpt-6.3-astra** (OpenAI Responses API) for the after-call summary (`lib/server/scam-check/service.ts`).
- **Deploy gate** on paid routes: same-origin check, sliding-window rate limits, HMAC session tokens (`lib/server/deploy-gate/`).

## License

[MIT](LICENSE)