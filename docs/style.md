# How we write

We follow the [Google developer documentation style guide](https://developers.google.com/style) for every word a person reads: the app, the helper email, the hub, the README, and our PR, issue, and report text. Where this page names a house rule, the house rule wins: our readers are older adults on a phone call, often at 200% text.

PR and issue text follows this page from now on. Old PRs and issues aren't rewritten.

## The rules we use

| Rule | Google section | Example from our app |
|---|---|---|
| Write like a calm, knowledgeable friend. Plain, not cute. | [Tone](https://developers.google.com/style/tone) | "I can hear the call." (keep) |
| Put the most important thing first; conditions go before the instruction. | [Sentence structure](https://developers.google.com/style/sentence-structure) | "If you're not sure about this call, hang up…" (keep) |
| Address the reader as "you". The app speaks as "I". | [Second person](https://developers.google.com/style/person) | "I couldn't email Ana." (keep) |
| Active voice, present tense. | [Voice](https://developers.google.com/style/voice), [Tense](https://developers.google.com/style/tense) | "Your notes are saved." → keep; it's a state, not an action. |
| Short sentences and plain words. Use the word list. | [Word list](https://developers.google.com/style/wordlist), [Global audience](https://developers.google.com/style/translation) | No idioms; this also helps the French and Spanish translations. |
| Common contractions are fine, and preferred for negatives. | [Contractions](https://developers.google.com/style/contractions) | "Don't share any codes." (keep) |
| No "please" in instructions, no exclamation marks, no "simply", "easy", or "just". | [Tone](https://developers.google.com/style/tone) | "Please check the email address." → "Check the email address." |
| Sentence case for headings, titles, buttons, and labels. No period after a heading. | [Capitalization](https://developers.google.com/style/capitalization) | "Find a call" (keep); "My calls" (keep) |
| Serial comma. | [Serial commas](https://developers.google.com/style/commas-serial) | "Chrome, Edge or Safari" → "Chrome, Edge, or Safari" |
| Dates are spelled out. Times are 12-hour with a space before uppercase AM/PM, and no ":00" on the hour. A time zone is named in full when one is needed. | [Dates and times](https://developers.google.com/style/dates-times) | Summary: "Thursday, December 17, 2026, at 3:45 PM". Email: "3:45 PM Eastern Time". |
| Ranges use a hyphen with no spaces. | [Dates and times](https://developers.google.com/style/dates-times) | "5-10 minutes" |
| Link text says where it goes; never "click here". | [Link text](https://developers.google.com/style/cross-references#descriptive-link-text) | Hub and README links. |
| Name UI elements by their exact label. | [UI elements](https://developers.google.com/style/ui-elements) | "press **Try again**" in docs. On screen, the label is written as it appears, with no quotes. |
| Accessible writing: don't rely on color or position alone ("the red box", "below"). | [Accessibility](https://developers.google.com/style/accessibility) | "Press Allow." (not "the blue button") |
| Don't announce features that aren't built yet. | [Future features](https://developers.google.com/style/future) | README and hub. |
| American spelling. | [Spelling](https://developers.google.com/style/spelling) | "color" in words a person reads. CSS names are code. |

## Where our house rules win (each is a named conflict)

1. **"Press" for on-screen buttons.** Google says "click" (mouse) or "tap" (touch), and keeps "press" for keyboard keys. Our readers use an iPad, a laptop, or a phone, and the packet uses "press" everywhere as one plain verb for every device. **House rule wins:** "press" for buttons, on every device.
   - One fix follows from this: problem a says "Click the small icon … then press Try again". That mixes the two verbs. The fix uses "press" both times; like every change on screen, the designer signs the new wording before it merges.
2. **Never certain about a scam.** "This sounds like a scam", never "This is a scam" (packet §1, hard rule 4). Google has no rule against hedging, so this stands alone.
3. **Banned words:** "AI", "transcript", "session", "analysis", and "sync" never appear on screen (packet §1, hard rule 5). Google would allow them; we don't.
4. **Short forms at 175% and 200%** (packet §0, rule 6). At the biggest text sizes a shorter line wins over a fuller sentence, even where Google would prefer the full one.
5. **Bold UI names:** Google bolds them in docs. The app's own screens don't bold a label inside a sentence; the label is plain text, written exactly as on the button. Docs, the README, and PRs do bold them.
6. **"Please" in a safety ask (open: the designer rules).** Google drops "please". On STOP, "Please call Ana." is a request to an older adult under stress. Until the designer rules, the STOP asks keep "please". The recommendation is to drop it: "Call Ana." is shorter, so it fits better at 200%, and it's clearer. Everywhere else, "please" goes.
7. **Time zones:** Google says to include one only when it's needed. The helper email always names one: the helper may be in another zone.

## French and Spanish

Google's guide covers US English only. The French and Spanish dictionaries follow these rules:

- **French:** Canadian French: 'courriel'; a non-breaking space before ':' and inside « guillemets », and no space before ; ! ?
- **Spanish:** neutral "usted" Spanish with ¿ ¡.
- **Both:** they keep the house rules above in meaning, including no certainty and no banned-word equivalents.

## How it's checked

- `scripts/list-strings.ts` lists every string a person reads (the app, the packet, the README, and the hub when given `--hub <dir>`) in `measure/results/54-strings.tsv`. Run it with `node scripts/list-strings.ts`.
- `tests/81-style-guide.spec.ts` runs the rules a machine can check (press for buttons, "please", "!", filler words, sentence case on labels, serial commas, spacing, time format, banned words, and never certain) over the app's strings. A new string that breaks one fails the test.
- The rest (tone, order, and plain words) is a reviewer's read, against this page.

## What this page doesn't change

The frozen prompt bytes (`check.md` and `summary.md` at `fde5abc`) stay as they are. The generated text follows these rules only through a separate eval, never by editing the frozen prompts.
