# Product Hunt launch kit (#13)

Everything for the launch form, ready to paste. The only step left for RT is to schedule the launch and opt into the Astra Challenge on their own Product Hunt account.

## The deadline

| | Pacific Time | Kuala Lumpur |
|---|---|---|
| **Scheduling and the Astra opt-in close** | Thu Dec 17, 11:59 PM | **Fri Dec 18, 3:59 PM** |
| Launch goes live | Fri Dec 18, 12:00 AM | Fri Dec 18, 4:00 PM |
| Launch day ends | Fri Dec 18, 11:59 PM | Sat Dec 19, 3:59 PM |

Sources: the [challenge announcement](https://www.producthunt.com/p/producthunt/the-gpt-6-3-astra-challenge-launch-dec-18-for-a-shot-at-meetings-with-openai-and-yc) ("schedule your launch for Friday, December 18 and opt in", scheduled by Thursday, December 17, 11:59 PM PT) and Product Hunt's [Build your product page](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page) guide (a launch "is visible starting at midnight Pacific Time and runs for the entire day"). PT is UTC−8 in December and KL is UTC+8, so KL is 16 hours ahead.

## Check these before scheduling

1. **The account can post.** A new personal account must wait one week before posting; subscribing to Product Hunt's newsletter gives immediate access. Company or branded accounts can't post at all. ([Product Hunt help](https://help.producthunt.com/posting/how-can-i-get-access-to-post))
2. **The link works on launch day.** Product Hunt prioritizes "fully launched products that users can explore and engage with immediately", and products that "only offer an email sign-up are not eligible for the homepage". ([Product Hunt help](https://help.producthunt.com/en/articles/484932-can-i-submit-an-unreleased-product)) The link depends on #2 (deploy to antiscamtools.tech/mycallhelper).
3. **Astra is really in the app.** The challenge is to "build something with GPT-6.3 Astra" ([announcement](https://www.producthunt.com/p/producthunt/the-gpt-6-3-astra-challenge-launch-dec-18-for-a-shot-at-meetings-with-openai-and-yc)). In this app Astra writes the after-call summary (#22). The maker's comment below says so, so #22 must be live by launch.
4. **No official contest rules are published.** The [challenge page](https://www.producthunt.com/contests/gpt-6-3-astra-challenge) links only Product Hunt's site-wide terms and states no eligibility, judging or branding rules (checked Dec 16). Its countdown has no date; the announcement's Dec 17 11:59 PM PT is the only stated deadline.
5. **Optional points boost.** The challenge page says: "Submit through the Product Hunt MCP in the ChatGPT app or Codex CLI before December 18 for a points boost on launch day." Scheduling in the normal web form also counts.

## Paste into the form

Field limits are from Product Hunt's [Build your product page](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page) guide. Character counts were measured.

**Name** (up to 40): `My Call Helper` (14)

**Tagline** (up to 60):

```
Granola for scam calls
```
22 characters. RT's own framing. If RT would rather not name another company in the tagline, the alternate is:

```
Live call notes in big type, with a STOP for scam calls
```
55 characters.

**Link:** `https://antiscamtools.tech/mycallhelper` (live once #2 ships)

**Description** (up to 500):

```
Put your phone call on speaker next to an iPad or laptop and press Start listening. My Call Helper writes plain notes in big type as you talk. If the caller asks for a code, gift cards or control of your screen, a red STOP says to hang up, and a family member gets an email. Every call is saved on your device, so you can look up what the doctor or the bank said days later. Made by a nonprofit, for older adults and the people who look out for them.
```
450 characters.

**Launch tags** (required, up to 3): pick from Product Hunt's list in the form. Suggested: something for seniors or accessibility, privacy, and artificial intelligence. The exact tag names weren't checked, because the list is only visible inside the form.

**Logo / thumbnail** (240×240 recommended): [thumbnail-240.png](thumbnail-240.png), the app's sound-wave icon.

**Gallery:** the seven images in [gallery/](gallery/), in order. See "Gallery" below.

**Video** (optional, added by link): the demo clip, once recorded. See "Demo clip" below.

**Astra Challenge:** opt in during scheduling.

### Maker's first comment (up to 5,000; this is 1,661)

Lines in [brackets] are for RT to fill in or delete before posting.

```
Hi Product Hunt, I'm [RT's name], and I run a small nonprofit, [Anti-Scam Tools].

My mom lost about $6,000 to a fake phone-company support number she found on Google. The "agent" talked her into sharing her iPhone screen. She's not careless. She was on a call with someone who sounded helpful, and nobody was next to her to say "wait, hang up."

My Call Helper is that someone. Think Granola, but for the calls that go wrong.

How it works:
• Put the call on speaker and set the phone next to an iPad or laptop. (Phones don't let apps listen to their own calls, so it runs on a second device.)
• Press Start listening. Notes appear in big, plain words as you talk.
• If the caller asks for a code sent to your phone, a password, gift cards or crypto, or to see your screen, a red STOP tells you to hang up. Your helper (a son, a daughter, a friend) gets an email right away.
• When the call ends, GPT-6.3 Astra writes the summary: what the call was about, the warning signs it heard in the caller's own words, and what to do next.
• Every call stays in "My calls", so you can search for what the doctor said on Tuesday. For someone with memory problems, that's the reason to open it every day, not just when a call feels off.

Made for older eyes and nerves: text up to 200%, high contrast, no sound during the call, no account and no login. Notes stay on your device, and no recording is kept.

[Try it without a real scam: the sample call at LINK (#23).]

The code is open source: https://github.com/aibraincoach/mycallhelper

One ask: try it with a parent or grandparent, and tell me which words confused them. That's the feedback I can't get anywhere else.
```

Sources for the claims in it: the founding story is RT's own (project notes, Dec 13); "phones don't let apps listen to their own calls" is Apple's DTS answer: "There is no public API that allows a third-party app to capture microphone input … while a regular cellular call is active" ([Apple Developer Forums](https://developer.apple.com/forums/thread/856047)); Android's case is in the project notes, not re-checked here. Every product claim (STOP triggers, helper email, 200% text, no sound, notes on the device, no recording kept, no account) is in the [build packet](../../docs/build-packet.md) §1, §4–§6. The repo is public under the [MIT licence](../../LICENSE).

## Gallery

Seven images at **1270×760**, the size Product Hunt recommends ([guide](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page)), plus `@2x` copies at 2540×1520 (same ratio, sharper). The app's own colours (packet §3); no third-party logos or marks.

| # | File | Headline | What it shows | Replace with a real screenshot when |
|---|---|---|---|---|
| 1 | [01-hero.png](gallery/01-hero.png) | Granola for scam calls | iPad on STOP beside a phone on speaker | #2 deployed, #23 sample call reaches STOP: iPad landscape, 100% text |
| 2 | [02-how-it-works.png](gallery/02-how-it-works.png) | Works with the phone you already have | The three Welcome steps and the "On a phone call?" card | Keep: these are drawings and verbatim packet copy |
| 3 | [03-notes.png](gallery/03-notes.png) | Notes as you talk, in plain words | iPad, "No warning signs so far", with notes | #23 running, before the first warning |
| 4 | [04-warnings.png](gallery/04-warnings.png) | "Be careful" first. STOP when it counts. | "Be careful" with a quoted line, then STOP | #23 at its `careful` and `stop` points |
| 5 | [05-family.png](gallery/05-family.png) | Your family hears about it right away | The helper email and the summary's verdict | #6 email sent (screenshot the real inbox) and #22 summary |
| 6 | [06-my-calls.png](gallery/06-my-calls.png) | Every call, remembered | "Find a call" searching "doctor" | #8 My calls, with two or three made-up calls saved |
| 7 | [07-eyes-privacy.png](gallery/07-eyes-privacy.png) | Made for older eyes. Private by design. | Phone STOP at 200%, iPad STOP at 200% with high contrast | #10 layout test passes on the real devices |

**How they're made.** `node design/tools/build-gallery.mjs` captures the listening screens from the measured mockups in [design/mockups/](../mockups/) (all panels fit; see [design/DESIGN.md](../DESIGN.md)) and renders [gallery/slides.html](gallery/slides.html). To swap in real screenshots, save them over the files in [gallery/src/](gallery/src/) with the same names and run `node design/tools/build-gallery.mjs --slides-only`. Slides 5 and 6 are drawn in HTML from packet copy, because those screens have no mockups yet; replace those parts by editing `slides.html`.

**Brand note.** The packet's sample call (§9) names a real Canadian carrier. The gallery swaps it for "the phone company", so no real company appears to be involved in a scam in public images. The demo clip should do the same.

## Demo clip

Target: about 60 seconds, landscape, recorded on the real app. Product Hunt adds video by link. No narration is needed during the call itself, because the app never makes a sound while listening (packet §1, rule 3) and the call audio is the story.

**Set-up:** iPad in landscape on a stand, a phone beside it on speaker. The phone plays the two-voice recording of the §9 sample call, [fixtures/sample-call/sample-call.wav](../../fixtures/sample-call/sample-call.wav), re-voiced with "the phone company" instead of the carrier's name. Helper set to "Sarah" with a test inbox. Camera over the shoulder, so the phone and the iPad are both in frame; capture the iPad screen separately for cut-ins.

| # | Time | Shot | On screen | Voice-over or caption |
|---|---|---|---|---|
| 1 | 0–5s | Close-up: a phone ringing on a kitchen table | Unknown number | Caption: "Scammers call people like my mom every day." |
| 2 | 5–10s | Hand taps Speaker, sets the phone beside the iPad, taps "Start listening" | My calls → Listening | VO: "Put the call on speaker, next to your iPad, and press Start listening." |
| 3 | 10–22s | iPad screen capture | Notes appear line by line; "No warning signs so far" | Call audio: "Hi, this is Kevin from billing. There's a problem with your account and it'll be cut off today." |
| 4 | 22–30s | iPad screen capture | Panel turns amber: "Be careful", the quoted line | Call audio continues: the $50 credit, "install AnyDesk" |
| 5 | 30–38s | Over-the-shoulder, then iPad close-up | Red STOP: "Hang up the phone now." | Call audio: "Read me the code. You need to do this in the next ten minutes." Then silence. |
| 6 | 38–42s | Hand ends the call, taps "I hung up" | "Writing your summary…" | — |
| 7 | 42–48s | Phone screen of "Sarah" | The helper email arriving: "… may have had a scam call" | Caption: "Her helper knows right away." |
| 8 | 48–55s | iPad screen capture | Call summary: "Scam warning. … You hung up. Well done." Then My calls with the call at the top | VO: "Afterwards, Astra writes what happened, so nothing is forgotten." |
| 9 | 55–60s | End card | Sound-wave mark, "My Call Helper", antiscamtools.tech/mycallhelper | VO: "My Call Helper. A friend on the screen for every call." |

**Captions on every line,** since many viewers watch muted. **Real screens only** in shots 2–8: they depend on #2, #6, #22 and #23. Until those ship, the gallery images stand in.

The buildathon video is a separate deliverable with its own four-part format and closing line ([what to submit](https://ultra-fast-buildathon.fireworks.ai/what-to-submit)); shots 2–8 can be reused there.
