# My Call Helper V5: one design for the whole app

Design thread, December 29. The owner rejected the live interface as a whole. This spec replaces
every earlier design rule, board, token and size patch (V1 to V4, the large-print look, the warm
boards, every "signed" PR comment). Where this spec is silent, ask the design thread; do not reuse an
old rule.

Two owner rules stay: calm screens are courteous ("please" stays), and STOP is short and unmistakable.

Boards (look at these first): https://claude.ai/artifact/TM2vuowoDKTYkJ3hGTmRWv
Tokens: `design/v5/tokens.css` (copy into `app/globals.css`, then delete the old tokens).

## 1. What was wrong (measured on the live site, Dec 29, 1366x768)

- Front page `/` used 12 text sizes (14 to 72px) in two fonts; `/welcome` used 10 (16 to 60px). Two different front pages are live.
- Main buttons on six screens: 56, 57, 58, 59 and 64px tall, 193 to 728px wide, 18 to 22px words.
- The top bar mixes a 40px circle (?), a 44px rounded square (Aa) and an 88x44px button (My calls); on `/welcome` the Aa is a circle.
- Colours in use at once: olive, lime chip, blue chip, brown, honey, pink, red, amber, black.
- On a laptop, the call screen and My calls are a phone column with the rest of the screen empty.
- Hand-drawn illustration, a fake phone frame and a drawn copy of the browser permission box.

Arshan Adili's rules this answers (vault `Projects/Obsidian/Creators/Arshan-Adili`, `Sources/2026`):
one spacing scale, related things closer, few spacing sizes per screen (DgqecrwSBbH); one main button,
at the bottom on phones, one accent colour only on it (Dglj1ZKuoqe); no pill tags, no serif display
headings, no everything-centred, no shadows on everything, no illustrations or device mock-ups
(BTRaro2BMQQ, DgMwWvySDYk); buttons show progress and explain a disabled state (Dgp_nxgSOdu);
predictable navigation, no gesture-only actions (Dgtu1cRyLXi).

## 2. The system

**Font.** Atkinson Hyperlegible Next only, 400 and 700 (STOP word 800). Delete Literata and the
"Inter Digits" subset. Times use `font-variant-numeric: tabular-nums`.

**Text sizes.** Four, app-wide, all times `--text-scale`:

| Name | Size / line | Use |
|---|---|---|
| Display | 44/52 bold (34/40 under 600px wide) | One per screen: the page title |
| Title | 26/34 bold | Card headings, section headings |
| Body | 20/30 | Everything read |
| Small | 17/24 | Times, meta, hints, footnotes |
| STOP | 64/64 extra bold (52 on phones) | The word STOP only |

No caps labels, no letter-spacing, no italics, nothing under 17px. A screen uses at most three of the four.

**Colour.** As in `tokens.css`. Green `--c-accent` is used ONLY on the main button, links and the
focus ring. Red only on STOP. Amber only on Be careful. The green dot only beside "No warning signs".
No other colours, tints, gradients or shadows.

**Spacing.** 8 inside a group (label to its text), 16 between items, 24 inside cards, 40 between
sections, 64 page edge on laptops (20 on phones). Nothing else.

**Buttons.** One component, `<Button kind="main|plain|stop-main|stop-plain">`. Revised Dec 29 after the owner's
review: one size only.
- Every button is 56px min-height and exactly 280px wide on laptops (600px wide and up), full width on
  phones. 12px corners, 20px bold. At most TWO buttons on any screen state, at most one of them green.
  Every other action is a text link or sits in a "More" menu. Words wrap between words and the
  button grows taller; words never shrink and never break inside a word.
- `main`: green fill, white words. One per screen.
- `plain`: white fill, ink words, 1.5px inset `--c-control` edge.
- On STOP: `stop-main` white fill with red words, `stop-plain` transparent with a 2px white edge.
- Text link: 20px bold green, underlined. For a third, minor action only.
- The top bar has no buttons: "My calls", "Help", "Text size" are 17px bold ink text links with a 48px
  tall hit area.
- Phones (under 600px): buttons live only in the white bar pinned to the bottom, stacked, the main
  button LAST, nearest the thumb. On STOP that bar holds plain "Call Sarah" and a red-filled
  "I hung up" (`stop-main` on phones = red fill, white words). Laptops: side by side, main first.
- Pressed: `--c-accent-pressed` (plain: `--c-sunken` fill). Busy: words change ("Starting…"), size
  stays. Disabled: never; show the reason as a Small line under the button instead.
- Focus: `--focus` on every control.
- Delete every pill (`border-radius: 999px`), chip, circle button and the Free/Listening badges.

**Boxes only for warnings.** Notes, the calls list, Help questions and saved-call sections sit on the
page with 1px `--c-line` dividers, never in cards. The only card on a screen is the status or verdict
card, and on the front page the STOP preview.

**Cards.** One component, `<Card tone="plain|careful|stop">`: 16px corners, 24px padding.
plain = white with 1px `--c-line`; careful = `--c-careful-bg` with 1px `--c-careful-edge` and
`--c-careful-ink` words; stop = `--c-stop` fill, white words. No shadows, no side stripes,
no cards inside cards.

**Top bar.** 72px, white, 1px `--c-line` under it. Left: mark (32px green tile with four white
bars, `design/v5/mark.svg`) and "My Call Helper" 20px bold; the mark links to
My calls once a call exists, else to the front page. Right: 17px bold text links (48px tall hit area) "My calls", "Help",
"Text size". Under 600px wide: "Help" and "Text size" in full words; only when the words would not fit beside the name (in practice at 175% and 200% text) "Text size" becomes "Aa" with aria-label "Text size", and My calls is reached from
the mark. If the mark, the name, "Help" and "Aa" still do not fit in the 72px row (320px wide at 200%), the words "My Call Helper" are hidden and the mark stays, 32px, with the accessible name "My Call Helper"; the row never wraps to two lines and "Help" and "Aa" keep their 48px tap areas. "Text size" opens a dialog, so in code it is a `<button>` styled as the text link. During a call the left shows "Listening · 1:24" (no dot); the right shows the "Text size" link.
"Stop listening" is a plain button under the status card (laptop) or in the bottom bar (phone).

**Layout.** One centred container, `--container` 1120px wide, text left-aligned inside it. Reading
screens (front, microphone step, help, problem, not found, helper form) keep their words to 640px.
At 1024px wide and up the call screen and the saved call use two columns (section 3).

## 3. Screens

Board names in brackets.

**Front page** (Front page, laptop and phone). One page at `/`; `/welcome` redirects to `/`.
Display "I listen to your phone call and tell you if
it sounds like a scam." (laptop 52/60 here only); Body line; buttons main "Try a sample call", plain
"Start a real call"; Small "Free. No sign-in. I don't keep a recording. Your notes are saved on your device." Laptop: on the right, a flat card with the real call screen at
STOP (built from the same components, not an image of a phone). Under it, to build trust: Title "Scams cost older people billions" and the three sourced figures
already in `en.ts` (FBI via AARP $7.7 billion, FTC $2,210 median phone loss, CAFC 5 to 10%) as rows
with dividers (figure in Display on the left, Body label and Small source link on the right; no
three-column grid, no cards); then two sections side by side, "Who listens" (a computer program, not a
person; sound goes to OpenAI and Fireworks to write notes and check; notes stay on the device, the
sound is never kept) and "Who made this" (the existing Help words: Hold On, Check First, AI Braintrust
Foundation, Canada); then the existing "If you've lost money" lines as Small text. Phone: first screen is
headline, Body, a small STOP preview card, the Small line, and the two buttons in the pinned bottom bar;
the facts follow below. Delete the illustration, the steps row, the Free chip and the repeated half.
Recording and privacy wording: as live, see section 9.

**Microphone step** (Microphone step). Small "Step 1 of 2"; Display "Let me hear the call"; Body
"When you press the button, your browser will ask to use the microphone. Please press **Allow**.";
main "Allow the microphone", plain "Not now"; Small privacy line with a "How I use it" link to Help.
Delete the drawn browser box. Blocked: the same screen with the existing blocked words in a plain card
and main "Try again".

**Call screen** (Call, calm / be careful / STOP, laptop and phone).
- Laptop (1024px wide and up): left column 440px holds the status card; right column holds
  Title "What they said", the notes, and under a 1px line, Small "Said just now" with two Body lines of
  live words in `--c-muted`. Notes sit at the bottom of their column and fade out under a 64px
  mask at the top. "Stop listening" is a plain button under the status card (not in the top bar).
- Phone: status card on top, then the notes, then the live words, then a white bottom bar with a
  full-width plain "Stop listening". On STOP the red card hugs its words (STOP, Hang up now., reason,
  false-alarm link), the newest note shows under it, the live words hide, and the bottom bar holds
  "Call Sarah" and the red "I hung up". The red never fills the screen (owner, Dec 21).
- Notes: Small time (40px column, muted) and Body words; the newest note is bold on a `--c-sunken`
  band with 12px corners. A note that caused a warning carries a Small bold tag under it, "Be careful"
  (`--c-careful-tag`) or "STOP" (`--c-stop`).
- Status card per state (all words as today unless shown):
  - Connecting: plain card, Title "Getting ready to listen", Body line, plain "Cancel".
  - Say this first: plain card, Title "Say this first", Body bold quote, Small "Some places require it. A
    scammer may hang up when they hear it."; main "I said it" in the bottom bar (phone) or under the card.
  - Calm: plain card, Title "No warning signs yet", Body "If they ask for a code, a password, a card
    number, gift cards or your screen, please hang up."
  - Be careful: careful card, Title "Be careful", Body what to do, Body "They said: **quote**." plus why.
  - STOP: stop card, "STOP" (STOP size), Title "Hang up now.", Body reason, then stop-main "I hung up",
    stop-plain "Call Sarah" (or Body "Call someone you trust."), Small link "This is a false alarm".
    STOP never animates.
  - Problem, can't hear, not listening: plain card, Title with the existing words, Body, main "Try again".
    A problem never replaces Be careful or STOP; it waits.
- The card keeps the height of its words; the notes move once when a warning arrives (accepted; no
  reserved empty space).

**My calls** (My calls, laptop and phone). Display "My calls" with main "Start listening" beside it
(laptop) or in a white bottom bar (phone). A divider row "Add someone to call" with a text link "Add" (when a person is saved: their name, email and a plain "Change"). Calls grouped by
Small bold day ("Today", "Yesterday", then "Monday, December 21"), each group a list on the page with 1px
dividers. A row: Body bold title, Small meta "4:05 PM · 12 minutes", the status as Small bold text with
a 10px dot (STOP red, Be careful `--c-careful-tag` words with a `--c-careful-dot` dot, No warning signs ink with green dot, Not checked muted with
no dot), and a chevron. On phones the status is the third line. Delete the calendar date tiles. Empty:
Title "No calls yet", the three steps as on the front page, plain "Try a sample call".

**Saved call** (Saved call). Text link "‹ My calls"; Display title; Small date line; a "More ▾" text link that
opens a menu with Rename, Email Sarah and Delete.
Laptop: left column 520px with the verdict card (stop, careful or plain tone; Title + Body), sections "Warning signs" (Body list) and "What to do now" divided by a line, not in cards; right column
Title "Everything said" and the full transcript on the page. Phone: one column in that order, with a two-button switch
"Summary | Everything said" (plain buttons, the selected one in `--c-sunken` with ink edge and
`aria-pressed`). Sample call: the verdict card says it was a practice call and holds main "Start a real
call".

**Other screens** use the same parts without new ones: sample start (Display, Body, three Body lines
with ticks, main "Start the practice call"), Help (Display "Help", each question a plain button row
that opens its answer, Body), problem and not found (Display, Body, main button), helper form
(labels Body bold, hints Small, inputs 56px with 12px corners and 1.5px `--c-control` edge, main
"Save", plain "Not now"), Text size sheet (bottom sheet under 700px, centred 480px panel above; Title,
the size steps as plain buttons with the selected one pressed, a high-contrast switch).

## 4. Larger text

All sizes multiply by `--text-scale`. Nothing caps or shrinks. Where words don't fit, the screen
scrolls; the bottom bar (phone) and the top bar stay pinned. At 175% and up on phones the call screen's
status card and notes scroll together, and a "More below" text button (plain, 48px) shows at the
bottom edge while something is hidden. Buttons grow taller when their words wrap.

## 5. Build order

Each step is one PR with before/after pictures at 390x844 and 1366x768 (100%) and 320x568 (200%).
Nothing merges before the owner says yes; the design thread signs each PR first.

1. Tokens and base: `tokens.css` into `globals.css`, Atkinson only, delete Literata/Inter Digits, the
   old token set and every pill radius. Button, Card, TopBar, NoteRow, ListRow components.
2. Call screen (all states, phone and laptop layouts).
3. My calls and saved call.
4. Front page (merge `/welcome`), microphone step, sample start and end.
5. Help, problem, not found, helper form, Text size sheet.
6. Sweep: delete unused CSS modules, the illustration files and old proof tests that assert old sizes.

## 6. Done means (check on every screen, phone and laptop, 100% and 200%)

- At most 4 distinct font sizes (plus STOP on the call screen), one font family. A test counts them.
- Every button is 56px (48px in the top bar) min-height with 12px corners; no `border-radius: 999px`
  anywhere. A test reads every `button` and `a.button`.
- Exactly one main (green) button per screen state, or none.
- Only `tokens.css` colours appear (test reads computed colours).
- No horizontal scroll at 320px wide and 200%. No word broken inside.
- Text contrast 4.5:1 or more; control edges 3:1 or more; focus ring visible on every control.
- Laptop: the call screen and saved call use two columns at 1024px and up.

## 7. Revision, Dec 29 (after the owner's review and the design audit)

Measured on the redrawn boards: every laptop button is 280x56px, every phone button 350x56px (full
width at 390px). No screen has more than two buttons. New boards: Say this first (laptop and phone),
connecting, can't hear, problem, Help, add someone, empty My calls, Text size, and calm and STOP at 200%.
On phones the STOP word is `min(52px × scale, 80px)`: 52, 65, 78, 80, 80px at 100, 125, 150, 175 and 200%. It stops growing at 80px and never gets smaller as text goes up, so the reason fits above the pinned buttons.
The privacy sentence "We need this information in order to protect you..." stays word for word until
the owner answers the audit thread about it.

## 8. Front page, product first (Dec 29, replaces the hero layout in section 3)

No hero, no preview card. Under the opening sentence sits an "Example call" frame: a white panel, 16px corners,
with a sunken header band "Example call" (Small bold) and, at the right, "Not a real warning. This is
what you'd see on a scam call." (phone: "Not a real warning"). Inside is the real call screen at full
size: on laptops the STOP card (420px wide, with no buttons) beside "What they said" and its five notes,
the newest one in bold with its STOP tag; on phones the STOP card and the newest note only. ABOVE the
frame: Display "Put the call on speaker. I'll listen and tell you if it sounds like a scam." (two lines
on laptops, max 780px) with the Small "Free. No sign-in. I don't keep a recording..." line, and the two 280px buttons stacked at
its right; on phones the sentence is Title size and the buttons sit in the pinned bottom bar (sample
call last). At 1366x768 the buttons end at 248px from the top and the STOP card is fully in view. Then the figures, Who listens, Who made this, and the "If you've lost money"
line, as before. The heading over the figures is "Scams cost older people billions" (the $7.7 billion
covers all scams, not only phone calls). The example frame is never shown during a real call.

## 9. Privacy and recording words stay as they are live (Dec 29)

Until the owner decides (issue #583, AGY review via the PM), V5 uses the live words exactly:
`privacyNotice.sent` and `privacyNotice.why` ("We need this information in order to protect you. ...")
under "Who listens", `welcome.privacyLine` in the small line under the front-page sentence, and
`recordingLine` "Just so you know, this call is being recorded." on Say this first. Any earlier V5
rewording of these ("never the sound of the call") is withdrawn.

## 10. Privacy notice (Dec 29, issue #583)

**Who sees it:** only visitors from the EU, Iceland, Liechtenstein, Norway, British Columbia and Québec,
once, at the very start (front page, or whatever page they land on first). Nobody else. Never during a
call, never over a STOP, never on the call screen. It is a notice, not a consent request: one button.

**Short notice** (boards "Privacy notice, laptop/phone"):
- Phone: a white panel takes the bottom bar's place (24px padding, top line `--c-line`, soft shadow
  0 -8px 24px rgba(28,27,24,.08)); the page stays visible and scrollable above it. After "OK" the usual
  bottom bar with the two buttons returns.
- Laptop: a white card, 16px corners, `--c-line` edge, shadow 0 8px 32px rgba(28,27,24,.12), pinned
  24px from the bottom, as wide as the content column; words on the left, the 280x56 main "OK" on the
  right. Not a modal: no scrim, the page behind still works.
- `role="region"`, `aria-label="About your privacy"`; focus does not jump to it; it is the last thing in
  the tab order before the page content.
- Words: Title "About your privacy". Small: "My Call Helper is run by the AI Braintrust Foundation, a
  nonprofit in Alberta, Canada." + `privacyNotice.sent` verbatim. Small: "These companies may handle
  your call outside your country or province. Your notes stay on this device until you delete them." Link (Small
  bold) "Read the full privacy notice". Button "OK".
- "OK": in the EU, Iceland, Liechtenstein and Norway it is remembered only while the page is open, so the
  notice shows again on the next visit. In British Columbia and Québec it is remembered on the device.

**Full notice** (board "Full privacy notice, phone"; laptop is the same content in a 720px column):
page `/privacy`, open to everyone, linked from the short notice, Help and the footer. Sections with
`--c-line` dividers, Title headings, Body text: Who runs My Call Helper (AI Braintrust Foundation,
nonprofit company registered in Alberta, Canada; hello@holdoncheckfirst.org; mailing address via
holdoncheckfirst.org/privacy) / What I keep, and why (with `privacyNotice.why` verbatim) / Who receives
it (`privacyNotice.sent` verbatim, then OpenAI, Fireworks or OpenAI as backup, Vercel, Resend and the
helper) / Where it goes / How long it's kept / Your rights / If you're in the EU, Iceland, Liechtenstein
or Norway / If you're in Québec. Québec visitors get the French version by default.
How long it's kept lists, with "normally" (from each company's public documents): OpenAI misuse records
up to 30 days, longer for legal or safety reasons; Fireworks keeps no words after a check except a store
normally deleted within 24 hours; Vercel visit records 1 hour to 30 days, no calls on our server; Resend
emails and records 30 days, the helper's address and their yes or no until removed. Transfers: OpenAI,
Vercel and Resend publish contracts with the EU standard contractual clauses; Fireworks says it uses
them too (never "every call is covered", never "an assessment was done"). **One open gap, a dashed
"Waiting for:" box:** the EU legal basis for each use (with the owner). The English page links
"Lire cet avis en français"; the French page links "Read this notice in English". Not drawn on purpose:
any separate yes before a real call (open legal question).

**French (Québec) and large text.** If the planner confirms Québec needs French, Québec visitors see the
notice and `/privacy` in French first. There is no language link: French stays off in the rest of the
app, so the French notice ends with a plain "English" text link that swaps only the notice and `/privacy`. French short notice: Title "Votre vie privée"; "My Call Helper est géré par
l'AI Braintrust Foundation, un organisme sans but lucratif de l'Alberta, au Canada." + `fr.privacyNotice.sent`
verbatim; "Ces entreprises peuvent traiter votre appel à l'extérieur de votre pays ou de votre province. Vos notes restent sur
cet appareil jusqu'à ce que vous les supprimiez."; link "Lire l'avis de confidentialité complet"; "OK".
New French lines go to the usual translation review. Fit rule (corrected Dec 30): the bottom panel is as tall as its words, up to 80% of the window height,
measured from the bottom edge, so the page shows above it. It is never taller than its words, so it has no empty space. When the words would need more than 80% (French or English, any text size), it stops being a bottom panel:
it fills the space between the top bar and the bottom bar on a white page, its words scroll behind the
fade with "More below ↓" ("Plus bas ↓"), and "OK" sits alone in the pinned bottom bar. Measured on the
board (390x844, 200%, French): 1400px of words in a 659px view, no horizontal scroll, no word broken.

## 11. Call-screen states without their own board (Dec 29, builder questions for step 2)

Build them from the V5 parts with today's words and actions. Same rules as everywhere: at most two
buttons, one size, main last on phones; laptop buttons under the card, phone buttons in the bottom bar.
- **After the call** (waiting for the last check, held, open): the plain status card with today's words;
  while waiting, no buttons and no empty box where the count would be (the card hugs its words).
- **Hung up after a STOP** (only when the last check finds STOP after the call ended; when the person presses
  "I hung up" on a STOP, they have acted, so today's after-call card and 5-second count stay, as a plain V5 card
  with "Stay here" plain and "Open now" main): the STOP card stays as it is (a warning only leaves when the person acts);
  "I hung up" is gone, "Call Sarah" stays, and the way on is today's link to the saved call under it.
- **Reconnecting while a warning shows:** the Be careful or STOP card stays exactly as it is; the
  reconnecting line goes in the top bar status ("Reconnecting…" in place of "Listening · 1:24").
- **Not checking / still checking:** plain status card with today's words; no green, no "No warning signs".
- **Can't hear while a warning shows:** the warning never moves or changes. Under it, one row on the page
  (not a card): the "!" mark, 20px bold "I can't hear the call", then two text links: "Try again" (reconnects
  the microphone in one press, as today) and "What to do" (opens the can't-hear sheet over the call). The sheet
  gets "Try again" as its main button, "Back to the call" as the plain button, "Read all help" as a text link.
  No extra button on the call screen, so the two-button rule holds. In the phone
  bottom bar nothing changes.
- **Say this first:** "I said it" is the main button on the reminder card. "Stop listening" stays in its
  usual place as the plain button: under the card on laptops, in the bottom bar on phones. Two buttons, no link.
- **Connecting:** the top bar status says "Connecting…" with no time. The time starts only once the app hears
  the call. "Not listening" and "Reconnecting…" also show no running time.
- **Phone STOP:** the text wins over the board. The live words are hidden while STOP shows on a phone.
- **STOP card contents, in order:** STOP; "Hang up now."; the reason; the caller's words as one plain line,
  Body 20px, "They said: “…”" (no box, no label in capitals; left out when the words weren't heard on the call,
  as #384); the helper email line if there is one; then the false alarm link. The caller's words also stay in
  the notes. "Your notes are still below." goes: the notes are on screen beside or under the card.
- **Top bar during a call, 320px at 200%:** drop the mark first and keep the status words and "Aa". If it still
  doesn't fit, the bar grows: the status moves to its own line under the row, full size, and the bar gets taller.
  Never switch the status to a smaller size (text never shrinks as text size goes up). Screen readers always get
  the full status.
- **Problem before "I said it":** the problem card takes the card's place, with "Try again" main and
  "Stop listening" plain. When the problem clears, "Say this first" comes back if "I said it" wasn't pressed.
  Warnings (Be careful, STOP) still replace both at once.
- **Too quiet vs a real problem:** when the call is only too quiet ("I can't hear the call"), the card has
  "Stop listening" as its one button plus today's "More help" text link; no "Try again", because turning up
  the speaker or moving the phone closer needs no retry (the PhoneCantHear board is right; section 3 is
  corrected by this line). A connection or check problem gets "Try again" main and "Stop listening" plain.
  The same split applies to the row under a warning: "Try again" shows there only for a connection problem;
  when it is only too quiet the row has just "What to do".
- **Narrow phones at large text (under 360px wide and 175% text or more):** every card, not only the problem
  cards, gets 12px padding inside (was 24px) and the page side margin becomes 8px (was 20px). At 320px the card
  is 304px wide with 278px for words after its 1px edges, so "connection" (269px measured at 52px) fits with 9px
  to spare and "Something" (264px) with 14px. Text size, words and line breaks between words stay as they are.
  Buttons follow the same 8px page margin. (Corrected Dec 29 after the builder's browser measure; my first
  estimate of 247px was wrong.)

### Step 3 answers (My calls and saved call)
- **Width:** the page container stays 1120px. My calls uses one 840px column centred in it (the board is right).
  The saved call uses the full 1120px with its two columns.
- **Empty My calls:** two buttons, as section 3 says: "Start listening" main, "Try a sample call" plain.
  The board's text link is out of date.
- **Your person (helper):** one plain row above the list, not a card: Small muted label "Your person", then
  Body "Sarah" and its status after a middle dot in `--c-muted`: "waiting for their yes", "said yes", or
  "said no". At the right, text link "Change". With no person saved, the row reads "Add someone to call"
  as a text link. Shows only once there is at least one call.
- **Search:** text link "Search" at the right end of the "My calls" heading row, only with 6 calls or more.
  Pressing it puts a full-width search box in place under the heading (56px tall, same edge as the white
  button), focus in the box, and "Close" as a text link at its right.
- **Delete all calls:** text link at the end of the list, under the last row, in `--c-stop`, Small bold.
  It opens today's confirm dialog with its words; "Keep my calls" first.
- **Read aloud:** in the saved call's More menu, first item, then Rename, Email, Delete.
- **Your person row, detail:** under the name and short status, the helper's email on its own Small muted line,
  then today's #328 line for the status as a Small muted hint, word for word (it says what still happens:
  STOP emails while waiting, "call them" after a no). Nothing under "said yes" beyond the email. All of this
  shows only when helper emails are switched on; with emails off the row is just the name and "Change".
- **Saved call, order of sections:** Warning signs (only when there are any), What to do now, What was said
  (today's short summary points, Body, plain list), then Everything said (right column on laptops; second view
  on phones). Each section heading is Title 26px.
- **What to do now checkboxes stay.** Each step is a 48px-tall row: a 24px box with a 2px `--c-control` border and
  radius 4, then the step in Body. Ticked: box filled `--c-accent` with a white tick, words stay `--c-ink` (no
  strike-through). The whole row is the hit area. Ticks are saved with the call, as today.
- **Phone view switch (Summary / Everything said):** a two-part segmented control under the call title, full
  width, 48px tall, radius 12, `--c-control` border; the selected part is filled `--c-ink` with white text. It is
  navigation, not a button, so it does not count toward the two-button limit. "Start a real call" on a saved
  sample is the one main button in the bottom bar.
- **600 to 1023px wide:** one column with the same switch as phones.
- **Phone STOP on short screens (under 600px tall, 175% text or more):** "Hang up now." must be whole in the
  first view, never under "More below". The bottom bar keeps only "I hung up" (main). "Call Sarah" moves into
  the STOP card as a white 56px full-width button under the caller's words (as on laptops). The rest scrolls.
- **Saved sample call, top card:** plain white card, Title "That was a practice call", then one Body line with
  the sample's result word in its tag colour, e.g. "In a real call, you'd have seen **STOP**." (STOP in
  `--c-stop`, Be careful in `--c-careful-tag`). No red or amber card on a saved practice call.
- **Rename with an empty name:** "Save changes" stays a normal main button, not greyed and not disabled.
  Pressing it with an empty box keeps the dialog open, shows "Please enter a name." under the box (Small bold,
  `--c-stop`, linked to the box with aria-describedby) and puts focus back in the box. The line goes as soon
  as a letter is typed.

### Step 4 answers (front page and microphone step)
- **Front page Small line on phones:** directly under the opening sentence, above the example call, as on
  laptops (16px gap above, 24px below). The example call moves down by that much and scrolls; the buttons stay
  pinned in the footer. The line's words are section 8's, unchanged.
- **Microphone step "Not now":** goes back to where the person came from (front page or My calls). If the step
  was opened directly with nothing to go back to, it goes to My calls.
- **Saved call top card wording:** keep today's words: "Scam warning", "This call sounded like a scam." and
  today's true line about hanging up. The board's time ("I showed STOP at 1:22") is dropped: the app doesn't
  store it, and the card must only say what the app knows.
- **STOP after the call on short screens (under 600px tall, 175% text or more):** "STOP" and "Don't call them
  back." must both be whole in the first view. The bottom bar keeps one item only. With a helper: "Call Sarah"
  stays pinned (the safe action), and "See the summary" moves into the red card as its last line, a white
  underlined text link. Without a helper: "Call someone you trust." moves into the card under the reason as
  plain white text, and "See the summary" stays pinned as the only item.

### Call screen bottom bar: fixed slots (safety, replaces earlier button-order rules during a call)
- **The bottom slot is the "end" slot.** During a call on phones, the lowest place in the bar always holds the button that ends listening: "Stop listening" while calm, Be careful or a problem shows, and "I hung up" while STOP shows. Both end listening, so a tap that lands in that slot during the change does what the person meant. Nothing else ever enters the bottom slot during a call, and this button never moves up or down.
- **Other buttons go above it, never in its place.** "I said it" (Say this first) and "Try again" (problem) sit in the slot above, 16px gap. During a call this overrides "main button last". The bar grows upward; the content above gives up the room and the More below rule applies as usual.
- **"I said it" pressed:** the upper slot empties and the bar shrinks from the top. "Stop listening" stays exactly where it was.
- **Problem appears or clears:** "Try again" appears or leaves in the upper slot only.
- **STOP appears:** "I hung up" takes the bottom slot in place of "Stop listening" (same effect: listening ends). "Call Sarah" goes in the upper slot. On short screens follow the earlier STOP short-screen rules, but the bottom slot is still "I hung up".
- **New-button guard:** a button that has just appeared or moved ignores presses for 600ms, and a press counts only for the button where it started. Bottom-slot buttons are exempt, so "Stop listening" and "I hung up" always work at once.
- **Laptop:** the buttons sit fixed at the bottom of the left column, 24px above the window's bottom edge, 280px wide, left-aligned with the card. Same slots: the end slot is lowest, and the upper slot sits 16px above it. The card sits above them, and when it is too tall it scrolls on its own inside the column (with the More below rule), never pushing the buttons. Between the card and the buttons there is at least 24px.
- **Laptop STOP:** "I hung up" (end slot) and "Call Sarah" (upper slot) leave the red card and sit in the same fixed place. The red card ends with the false alarm link. Without a helper, "Call someone you trust." stays in the card as text.
- **Top bar after the call has ended (all screens):** the bar shows no status words and no time, only the mark and app name on the left and "Help" / "Text size" (or "Aa") on the right, in one 72px row. The red card or the after-call card already says what happened; screen readers get "Call ended" as the hidden status. This applies to STOP after the call too. On the 320x568 200% case it saves about 109px, which covers both measured shortfalls (52px with a helper, 94px without).
- **"See the summary" stays at full size** (never Small). If "Don't call them back." is still not whole after the top bar change, "See the summary" leaves the bar and becomes the last line of the red card, a white underlined Body link, and the bar keeps only "Call Sarah" (with a helper) or nothing (without one).
- **Tablets, 600 to 1023px wide, one column:** yes, the same fixed buttons as laptop: 280px wide, lined up with the card's left edge, 24px above the window's bottom edge, same slots and same STOP rule.
- **Checking stops while Be careful or STOP shows (safety):** both signals; the warning card itself never changes.
  - **Top bar:** "Listening · 1:24" becomes the "!" mark + "Not checking" (today's word), with no time, until checking works again. It is always in view, so this is the signal on every screen size.
  - **Row under the warning** (same pattern as the can't-hear row, not a card): "!" mark 20px, bold Body "I've stopped checking for warning signs", Body line "I can still hear the call, but I can't warn you right now. Please be careful.", then the text link "Try again" (retries the check only, never the microphone). On STOP the line is the same; STOP's own words stay first.
  - When checking works again, the row goes and the bar shows "Listening · time" again, with no other change.
  - **Small phones at 200%:** the top bar follows the 320px rule (drop the mark first, then the status takes its own full-size line), so "Not checking" stays in view. The row may sit below the first view; More below shows as usual. On short-screen STOP the row comes after "Hang up now." and the card's other lines.
  - The bottom slots don't change: "Try again" here is a text link in the row, not a bar button, so nothing moves under a finger.
- **Leaving while the last words are checked (after a call):** the top bar links stay as they are; nothing hides or changes shape. When the person presses "Help", "Text size" stays usable at once (it opens a dialog on this page), but "Help" and the app name wait. Right away a Body line appears in the after-call card, under its heading: "One moment, please. I'm checking the last words, then I'll open Help." (with "My calls" in place of "Help" for the app name). It is announced politely to screen readers. The link gets no spinner and no other change.
  - When the check and the save are done, the page opens. The longest wait is the check's own 10 seconds.
  - If a late STOP comes, the line goes, the move is cancelled, and STOP shows as specified.
  - A second press changes nothing.
- **Laptop and tablet STOP on short windows (window under 700px tall, 175% text or more):** "Hang up now." must be whole in the first view, with at least 16px to spare. Three steps, all together:
  1. "Call Sarah" moves into the red card as a white 56px button, 280px wide, under the caller's words (as on short phones). The fixed place keeps only "I hung up" in the end slot, so it doesn't move.
  2. The space between the top bar and the card goes from 40px to 16px (on the spacing scale; not 12).
  3. The STOP word uses the phone size, `min(52px × scale, 80px)`, so 80px at 175% and 200%.
  By the measured numbers, steps 1 and 2 save 94 + 24 = 118px. Step 3 saves the rest: about 48px if the laptop word is 128px at 200%. The builder confirms the 16px spare at 1366x568 and 1024x600 at 200%, with and without a helper. Without a helper, "Call someone you trust." already sits in the card.

### Short, wide windows: side rail layout (phones held sideways, short laptop windows)
- **Starts:** window under 500px tall and at least 640px wide, at every text size (so changing text size never swaps layouts). **Ends:** at 500px tall or more, or under 640px wide, where the normal layouts apply. It covers every call state: calm, Say this first, connecting, problem, too quiet, Be careful, STOP, and after the call.
- **Two areas, side by side, 24px outer margin and 24px between them:**
  - **Left, the content column** (all the width left over: 844 − 24 − 24 − 24 − 320 = 452px at 844x390): the card first, then the notes. It runs from 16px under the window top to 16px above the bottom, and scrolls on its own, with the More below rule. There is no separate top bar here.
  - **Right, the rail**, 320px wide and fixed, never scrolling. From the top down: the mark and status ("Listening · 1:24", "Not checking", etc., same words and rules as the top bar, up to 2 lines), then the links on one line (48px targets): "Text size" only while a call is live, as in the top bar; "Help" joins it once the call has ended. At the bottom, the button slots: the end slot is lowest, 16px above the window's bottom edge, and the upper slot sits 16px above it. Buttons are 320px wide.
- **Button labels in the rail** stop growing at 32px (reached at 160%), so "Stop listening" and "I hung up" stay on one line. The button height is 56px, or the label plus 16px above and below if that is more (64px at 32px). Text never gets smaller as the size goes up.
- **Main line first:** the card's heading and main line ("Hang up now." on STOP) must be whole in the first view of the content column. On STOP the word uses the phone size (80px at 175%+), "Call Sarah" sits in the rail's upper slot, and "I hung up" in the end slot. Nothing else is pinned.
- **Fixed slots hold:** the end-slot button sits at the same place in every state, and the guard rule applies.
- **The builder checks** 844x390, 740x360 and 1366x480 at 100, 150, 175 and 200%, in all states, and confirms that the heading and main line are whole and that the end slot never moves.
- **STOP after the call, no helper, under 600px tall at 175%+ where the button doesn't fit** (measured: 320x568 at 200%, 3px short): apply the fallback already given. "See the summary" becomes the last line of the red card, a white underlined Body link (the same as with a helper), and the bottom bar is removed entirely, so the content gets the full height. At 175% the white button fits (36px spare) and stays. The rule is "button if 'Don't call them back.' is whole with it, otherwise link in the card", not a fixed size switch.

### Step 5 answers (Help, Text size, helper form, error pages)
- **Help:** one 640px reading column at every width, laptop included, centred, with the questions opening in place. Today's links stay as text links in two places: inside the answer that mentions them (for example "Try a sample call" at the end of the answer about how to start), and at the end of the page under the Title "Try it", with "Try a sample call" and "Add someone to call" on their own lines, 48px targets, 8px apart. No buttons on Help.
- **Text size: the board counts.** A preview line in Body ("This is how big the words will be."), then "Smaller" and "Bigger" as two plain buttons side by side (each half the width, 16px gap, 56px tall), with the step under them in Small muted text ("Size 3 of 5"). At the smallest step "Smaller" is greyed but still reachable and says why on press (Small: "This is the smallest size."), and likewise "Bigger" at the largest ("This is the largest size."). "Done" is the main button at the bottom. The Smaller and Bigger pair counts as one stepper control toward the two-button limit. The contrast row stays below the stepper as today (a switch row). Section 3's "size steps as plain buttons with the chosen one marked" is replaced by this.
- **Helper form, in this order:** "Their name", "Their phone number", "Their email", "Your first name". Each hint goes above its box, with no placeholders. "Their email" and "Your first name" show only while helper emails are switched on. While they are off, keep today's line about not emailing yet, under the title. Required and optional fields stay as today. There is no extra privacy paragraph: only today's line under the title ("If a call sounds like a scam, I'll email this person so they can check on you." or, with emails off, "If a call sounds like a scam, I'll remind you to call this person. I can't email them for you yet.") and today's field hints. "Save" is the main button and "Cancel" the plain one.
- **"Something went wrong" and "Page not found":** yes. Display heading, Body line, today's actions as V5 buttons (one main, at most one plain), and today's words.
- **Saved call, summary failed while saving is still slow:** "I'm sorry — I couldn't write a summary of this call. I'm still saving what was said, so please keep this page open." When the save finishes, the second sentence changes in place to today's "Everything that was said is saved." (announced politely; nothing else moves). The buttons stay "Show everything that was said" and "Try again". If saving fails, the existing "I can't save notes on this device right now." wording applies.
- **Saved call, saving failed:** "Try again" is removed. The card says: "I'm sorry — I couldn't save all of this call on this device, so some of what was said may be missing. I couldn't write a summary." The only button is a plain one, "Show what I saved" (not "Show everything that was said", which would be untrue here). In My calls the row says "Not checked", as for an unchecked call, but only if no warning showed. A warning always wins: if STOP or Be careful showed during the call, the row shows that warning as usual, and the saved call keeps its warning card on top, with the save-failed card under it.
- **My calls, calls can't be read:** never say "No calls yet". A plain card in place of the list: Title "I couldn't read your calls", Body "They may still be on this device. Please try again." Buttons: "Try again" as the plain button in the card, and "Start listening" stays the main button (pinned on phones), so the person can still start a call.
- **Helper can't be read but calls can:** the calls show. The Your person row stays and says "Your person · I couldn't read who you saved", with "Change" opening the helper form's existing "I couldn't read the person you saved" card (#390). It is never hidden, because hiding it would look as if no one was saved.
- **My calls row while a call is still saving (no warning showed):** the status shows "Saving…" in muted Small text, with no dot. It changes in place to the real status when the save ends ("No warning signs", or "Not checked" if the save failed). A warning always shows as soon as it is known.
- **Text size stepper with large text:** when either word doesn't fit on one line side by side, the two buttons stack, full width, 16px apart, with "Bigger" on top and "Smaller" under it. The rule is based on fit, not on a fixed size.
- **Your person row:** "Your person · Sarah" (with the status when emails are on), not "Sarah" alone.
- **Saved call titles on phones under 400px wide:** the Display title stops growing at 56px, so at 200% the title and the date line still leave the summary card in view.
- **Saved call on phones (under 600px wide, every text size):** the order is (1) one row with "‹ My calls" on the left and "More ▾" on the right, both in the Small size like the top bar links (48px targets; "More" leaves the date line), (2) the top card (scam warning, Be careful, practice, not-checked or failed card), 16px under the row, (3) the title, 16px under the card, (4) the date line at full width, (5) the Summary / Everything said switch, (6) the rest. The card comes before the title so that a long title can never push a warning out of the first view. At 320x568 200% the card's heading must be whole in the first view, with "More below" under it. Laptop and tablet keep the board's order.
- **"More below" placement (every page, replaces any earlier placement rule):** the pill has one fixed spot. It is centred, 8px above the pinned bottom bar (or 8px above the window's bottom edge when there is no bar), on a 56px fade that runs from the page colour to transparent. It never moves up the page to avoid links or buttons. The scroll area gets bottom padding equal to the pill's height plus 16px, so the last line can always scroll clear of it. It may cover only content that is fading out under the strip at that moment; once the person scrolls, that content moves out from under it. It never stands over the page title, a card's heading or a warning card at rest. If one of those would sit under the strip when the page opens, add space above it until it is clear, or leave it under the fade with no pill when nothing more is below. The pill hides as soon as the person scrolls or the end of the page shows.
- **Your person row at large text:** when "Your person · Sarah" and "Change" don't fit on one line, "Change" goes on its own line under the name, left aligned, 8px gap. Never split "Your person" across lines beside a link.
- **Numbered lists in sheets and cards:** the number sits inside the sheet's padding (24px, or 16px under 360px wide at 175%+), with the text in a hanging indent. Nothing touches the sheet's edge.
- **Saved call, summary failed or saving:** the failed/saving card is not a top card. The top card is only the result (scam warning, Be careful, No warning signs, practice, not checked). The failed/saving card is the first thing in the Summary view, under the switch. Phone order: back row, result card, title, date line, switch, failed/saving card, the rest.
- **"More below" after a scroll:** once hidden it stays hidden until the page is opened again or its content changes (a new card or a new warning). It never comes back on a timer. The same holds inside the STOP card during a call: it shows once when STOP opens and does not come back while that STOP stays.
- **When the fixed spot lands on a title or heading (short screens):** two steps, in order. (1) Under 600px tall at 175% text or more, only the main button stays pinned (or the end slot during a call). The other button leaves the bar and sits in the page right after the content it belongs to. (2) If a title or heading still sits under the spot when the page opens, the pill moves into the bottom bar as a row above the buttons: full bar width, 48px tall, Small text "More below ↓", bar background, no fade, so it covers nothing. The row goes away on the first scroll; the end slot never moves.
- **"More below" on the call screen and after a call (corrects the step 1 line above):** step 1 does not apply there. The section 11 slots and the small-STOP and late-STOP rulings stay exactly as written. Only step 2 applies: when a heading would sit under the pill, it becomes the 48px row. Phones: the row sits at the very top of the bottom bar, above the upper slot. Both slots keep their positions measured from the bottom edge, so when the row goes, only the bar's top edge moves down and nothing under a finger moves. Side rail: the row sits at the bottom of the content column, not in the rail, so the rail's slots never change. Step 1 applies only to pages without a section 11 ruling, such as empty My calls.
- **"Everything said" view while saving or after words were lost:** not the card. A short Small line in the muted ink, 16px under the switch (or under the column heading on laptops), 8px above the first words, with no button. Still saving: "I'm still saving what was said. Please keep this page open." The line goes once saving is done. Some words lost: "Some of what was said may be missing. I couldn't save all of it on this device." This line stays. Only the summary failed and all the words are saved: nothing extra shows on "Everything said". Laptops: the full card stays first in the Summary column, and the transcript column shows the same short line above the words.
- **Saved call while saving, no warning yet:** the top card is there from the start, in the result card's place. It is a plain white card: Title "Checking this call", Body muted "Please wait a moment. I'll show what I found here." No dot and no button. Its height is held from the first frame at the height of the taller calm result at the current width and text size (the "I couldn't check this call" card). When the result comes, it replaces the words inside the same card and the card keeps that height until the page is opened again, so the title, date line and switch never move. A real warning still appears at once. If it is taller and pushes anything, every button that moved ignores presses for 600ms, as in the call screen guard.
- **Held card when no warning showed and then saving failed:** the held card speaks only about checking, never about saving. Title "I couldn't check all of this call" when at least one check answered, or "I couldn't check this call" when none did. The body is the one those cards already have today (the partly checked and unchecked bodies, unchanged). No button. The saving message appears only once: in the failed card under the switch, which stays as written, and in the short line on "Everything said". My calls row: "Not checked", as written.
- **Body for "I couldn't check all of this call" (every partly checked call, words lost or not):** "I checked some of this call for warning signs, but I couldn't check all of it. Please read Everything said. If anything worried you, please call the company on a number you trust." The body for "I couldn't check this call" stays as today: "I heard the words, but I couldn't check them for warning signs. Please read Everything said. If anything worried you, please call the company on a number you trust."
- **Headings for the "More below" rule:** a step heading in the empty My calls steps ("Phone on speaker") counts as a heading. If one touches the pill's spot when the page opens, use the 48px row in the bar (step 2).
- **Saved call while the summary is written:** "More ▾" is there from the first frame, in the same place as on a finished call (phones: right of "‹ My calls"; laptops: right end of the date line). Items that aren't ready yet are greyed and say why when pressed. The writing line is one line only, "Writing your summary…", with no second line of dots. Nothing on the page moves when the summary arrives, except the Summary view's own content filling in below it.
- **Saved call "More ▾" menu while saving or writing:** "Delete" and "Rename" work at once. A name the person gives always wins: the summary never overwrites it. "Read aloud" and the email to the helper are greyed (still focusable). When one is pressed, a Small muted line appears inside the menu, right under that item, and stays until the menu closes. Still saving: "I'm still saving this call. Please try again in a moment." Writing the summary: "I'm still writing the summary. Please try again in a moment." Both items come alive by themselves when ready.
- **After some words were lost for good:** both stay in the menu, greyed, with the line under the pressed item: "Read aloud": "Some of this call couldn't be saved, so I can't read it aloud." Email: "Some of this call couldn't be saved, so I can't email it."
- **Front page, microphone step and sample call start page on short screens (under 600px tall at 175% text or more):** no pinned bar. The buttons sit in the page, main first, 24px under the heading and its lead line, and the page scrolls normally. "More below" uses its fixed spot 8px above the window's bottom edge, under the step 2 rule. The Display heading stops growing at 56px on phones under 400px wide, as on the saved call. Taller screens and other text sizes keep the pinned bar as built. The live sample call itself is a call screen and keeps the section 11 slots.
- **Front page, microphone step and sample call start page, under 360px wide at 175% text or more (adds to the short-screen rule):** the order is heading, main button 16px under it, the plain button (if any) 16px under that, then the lead line and the rest. The Display heading stops growing at 44px there, its 100% size, so it never gets smaller than at 100%. If the main button is still not whole in the first view, scrolling to it is fine, with "More below" showing the way.
- **"More below" row without a bar:** when step 2 uses the 48px row on a page with no pinned bar, the row is fixed at the window's bottom edge on the page colour with a 1px top line, and the scroll area ends above it. So nothing ever sits under the row, including a heading's last line. The row goes on the first scroll, and the scroll area then reaches the window edge.
- **Reason line under a greyed menu item:** it starts 8px below the item's focus outline (the outline sits 2px outside the item), so the outline never touches it.
- **Saved call opened by itself after a call:** the same page as when it's opened from My calls, from the first frame: "‹ My calls" and "More ▾" row, the held "Checking this call" card (or the warning), title, date line, switch, and the one-line "Writing your summary…". No separate near-empty page and no line of dots. This is part of step 3.
- **Long-word rule for every heading (replaces the one-off caps where it is stricter):** every heading (page Display, Title, card titles, sheet titles) grows with the text size, but stops growing at the largest size where its longest word, with any punctuation attached, fits on one line in its own box. It never goes below its 100% size. Measure in the page after fonts load, and again when the width or the text size changes. If even the 100% size doesn't fit, the word may break at the line end (never cut off, never an ellipsis). The 56px and 44px caps still apply where they are smaller. STOP keeps its own rule. This applies to every step, including the ones already signed. It changes nothing where words already fit, so the signed pictures stay valid.
- **Pinned pair on phones (front page, microphone step):** 16px between the two buttons, the same as the call screen slots.
- **Microphone blocked, under 360px wide at 175%+:** the order is heading, the blocked card, "Try again", "Not now", then the rest, so the button comes right after the words that name it.
- **Example call on the front page:** the example frame never scrolls on its own and never has its own "More below". It shows in full at every size, ending on the STOP note. Only the page has a "More below", at the window's bottom edge, when the page continues below the first view. A note with a warning tag (Be careful or STOP), in the example or in a real call's notes, counts as a heading for the "More below" rule. When one sits under the pill's spot, the page uses the 48px row at the window's edge (step 2), so the note is never covered.
- **Press area of text links and menu items (every step):** every text link and menu item gets a 48px-high press area that can't be seen, centred on its words. The words stay exactly where they are, and the area is at least as wide as the words plus 8px on each side. No two press areas overlap. Where two are too close for 48px each:
  1. A button always keeps its full 56px. A link next to a button gives way first.
  2. Between two links, the space is split evenly between them.
  3. No press area is ever smaller than 24px high. If 24px doesn't fit, the layout adds space between them instead (8px steps) until it does.
- **"This is a false alarm":** it gets the 48px area too, because a small target is harder to press on purpose. It is kept from being pressed by mistake by distance and time, not by size: its press area starts at least 24px away from the press area of any button, in the red card and in the fixed slots; and like every new control it ignores presses for 600ms after STOP appears. It never sits in the end slot or the upper slot.
- **Saved call on short screens (under 600px tall, 175% text or more):** no pinned bar, the same as the short-screen rule for the start pages. The buttons that would be pinned ("Start a real call" on a saved sample call, and any other bar button) go in the page, right after the top card and before the call's title, with 16px between them. The top card's heading stays at its size. "More below" then follows the usual rules for a page without a bar. Built in step 5.

### Helper answer page (/helper/confirm), built in step 5
- **Follows:** the microphone step. It has one 640px reading column, Display title, Body line, buttons, and no card except the problem card. The visitor isn't an app user, so it has no example, no list and no step counter.
- **Top bar:** the mark and "My Call Helper" as plain text, not a link, so the helper can't land in someone else's app by mistake. On the right, only "Text size". No "Help": Help is about using the app.
- **Buttons:** the same as the front page. Phones: pinned bar, plain button on top, main button in the end slot, 16px apart. Laptop: main first, plain under it, 280px wide, under the line. The short-screen rule applies (under 600px tall at 175%+ nothing is pinned). The line always comes before the buttons, at every size, narrow phones included, because the buttons are a consent and the line says what is agreed to. On the question and Stop states the order is always title, line, buttons. Where the buttons fall below the first view, "More below" leads to them under the usual rules. The under-360px start-page order does not apply to this page.
- **States and words** ("Sarah" is the person's first name; without one, see the last item):
  1. Question: title "Get emails for Sarah?", line "I'll email you only if one of Sarah's calls looks like a scam.", main "Yes, email me", plain "No, thank you".
  2. After yes: title "Thank you", line "I'll email you only if one of Sarah's calls looks like a scam." No buttons.
  3. After no: title "You won't get any emails", line "I won't email you about Sarah's calls. If this was a mistake, please open the invitation again and press Yes." No buttons.
  4. Stop: title "Stop these emails?", line "I won't email you about Sarah's calls again.", main "Stop these emails". Green, not red: red belongs to STOP alone. No second button.
  5. After stop: title "You won't get any more emails", line "I won't email you about Sarah's calls again. If this was a mistake, please open the invitation again and press Yes." No buttons.
  6. Not saved: the question's title and line stay. The problem card ("!" mark, white, ink edge) sits between the line and the buttons: "I couldn't save your answer. Please try again." The main button becomes "Try again" and sends the same answer again. The plain button goes.
  7. Old link: title "This link doesn't work any more", line "Please ask the person who added you to add you again." No buttons.
- **Loading:** the top bar, and after 400ms only, the Small muted line "One moment, please." where the title will be. No spinner.
- **Sending:** the pressed button says "Saving…" and is greyed; the other button is greyed; nothing moves. On success the page changes to the result state in place, and focus goes to its title.
- **No first name given:** the title becomes "Get these emails?", and the line in states 1 and 2 becomes "I'll email you only if a call looks like a scam." In states 3, 4 and 5, "about Sarah's calls" becomes "about these calls".
- **Changed words:** state 2 says "I" instead of "us", because the app speaks as "I" everywhere. Every other line is as today, plus the mistake line from the #328 ruling in states 3 and 5, and titles for states 2 and 3.
- **Saved call order at every size (replaces the width-based order):** the result card always comes before the call's title, at every width and height, upright or sideways. Order: back row, result card (STOP, Be careful, the calm result, the held "Checking this call" card, or the practice card), any unpinned buttons (short-screen rule), title, date line, then the rest. From 600px wide up, the back row, result card and title sit in the page header above the columns, at the header's full width; the two columns (Summary and Everything said) start under the date line as before. The warning is the most important thing on the page, so it is never below the title.
- **Shade behind sheets:** ink at 50%, the same for Help, Text size and every other sheet.
- **Press areas on wrapped links:** a link that wraps gets one 48px area per line; areas of the same link may touch each other. Rows that are one big target (a saved call in My calls, the "Your person" row with "Change", menu items) stay one area for the whole row.
- **"More below" over controls (every page, extends step 2):** the floating pill may rest only over plain text. If the pill or its 56px fade would cover anything that can be pressed or typed in (a field, a button, a checkbox, a link in running text, a list row), the page uses the 48px row instead, as it does for headings, warnings and tagged notes. This includes saved calls with a to-do checkbox under the pill.
- **Pinned buttons, every page (sums up the per-page rules):** two pinned buttons are always 16px apart. Under 600px tall at 175% text or more, nothing is pinned on any page except the call screen (which keeps its section 11 slots); the buttons go in the page under the usual order for that page.
- **Wrong-address page:** drop "Hear how it works in one minute." The "Try a sample call" button says it already.
- **Help, adding a helper:** the question is "How do I add someone to call?" and its link is "Add someone to call", the same words as the button in My calls and the link under "Try it".
- **Helper form when the saved helper can't be read:** Save is active, as in the normal form. Nothing is greyed. Pressing Save with a required field empty saves nothing: the message stands under that field, focus goes to the first empty one, and the unreadable helper stays as it is. Messages: "Please type their name." / "Please type their email." / "Please type their phone number." Required: with emails on, name and email; with emails off, name and phone. With emails off, the phone label drops "(optional)" and reads "Their phone number". With emails on it keeps "(optional)".

### Privacy notice, build answers (Dec 29, before the build)
- **Full text:** design/v5/privacy-text.md has every section in English and French, with the live strings used verbatim. It adds one section, "If someone added you to get emails", because the helper is a person whose data we keep too. The EU legal basis is filled in (Dec 30): one Body line and three bullets in the normal Body style, no box.
- **Not a gate (phones):** while the short notice shows, the page's own pinned buttons leave the bar and go in the page, under the usual order for that page (as in the short-screen rule), so Start, Allow and Save always work. The notice takes the bottom bar's place. When the notice fills the screen at large text, "OK" is the only action and is always in view; one press shows the page again. Pressing any page button or link before "OK" counts as "OK" for that visit. "Text size" and everything in its window do not count: the notice stays open, and its words grow with the page. "Help" in the top bar counts like a page link.
- **Links in the notice (phones and laptop):** "Read the full privacy notice" and, in French, "English" sit on one line, 24px apart, when both fit. Otherwise they stack, 8px apart, each with its own 48px press area. French: "Lire l'avis de confidentialité complet" first, "English" second.
- **French spacing:** the space before ":", "?", "!" and ";" is a no-break space everywhere in French (for example "Dernière mise à jour :"), so the sign never starts a line.
- **Where it shows:** on the first page the visitor lands on, except /privacy itself (reading the full page counts as told, under the same memory rule as "OK"), the call screen (live and sample) and the helper answer page. A visitor sent on from /listening to the microphone step sees it on the microphone step. The helper answer page doesn't show it, because its words are about calls; that page has the footer link instead.
- **Footer link "Privacy" ("Vie privée" in French):** for Québec visitors the link says "Vie privée", because it opens the French page, even though the page around it is in English. Everyone else sees "Privacy". Small muted link at the very end of the page content, after everything else, never pinned, 48px press area. On the front page, My calls, the saved call, Help, the microphone step, the sample call's start page, the helper form, the error and not-found pages and the helper answer page. Not on the call screen (live or sample), not in sheets, not on /privacy itself.

### Step 6 final look (Dec 30)
- **One-column pages on laptop and tablet (600px and up):** every page with one 640px column is centred in the window: Help, /privacy, the microphone step, the sample call's start page, the helper form, the helper answer page (all states), page not found, call not found and the problem page. Words stay left-aligned inside the column. This replaces "keep their words to 640px" inside the 1120px container for these pages. The front page, My calls (840px, centred) and the saved call keep their own layouts.
- **Footer "Privacy" link:** starts at the left edge of the column above it, on every page.
- **"My calls" in the top bar (600px and up):** stays as built: it shows only once at least one call is saved on the device, on every page except My calls itself, the call screen and the helper answer page. A first-time visitor gets no link to an empty list.
- **Saved Be careful call with no listed reasons** (for example after "This is a false alarm" and a failed summary): the card says "Some things in this call were warning signs." without "See below.". "See below." shows only when the Warning signs section is there.
- **Done means, the builder's reading is right:** (1) headings that stop growing to fit and the example STOP don't count toward the four sizes; (2) the privacy notice's green "OK" may stand next to the page's green button; (3) the top bar, "More below", the contrast switch and the Summary / Everything said switch are not buttons; (4) a line may break after a hyphen that is in the words, never anywhere else inside a word.
- **Call screen on tablets (600 to 1023px wide, one column), every text size:** at STOP, tablets follow the phone rule: the newest note, with its STOP tag, shows right under "What they said", and the live words ("Said just now") hide. In every state, the notes list is never shorter than its newest note. When the height isn't enough, the whole page scrolls instead of the list. The fixed buttons stay where they are (280px, lined up left with the card, 24px above the bottom edge). The page's scroll area ends above them, with bottom padding equal to the buttons plus 16px. The page never scrolls by itself, so the card's heading (STOP and "Hang up now.") stays in the first view. "More below" uses its 48px row above the buttons whenever a note sits under it.
- **Call screen on phones (under 600px wide, every text size), extends the tablet rule:** in every state the notes list is never shorter than its newest note. When the height isn't enough, everything above the fixed bottom bar scrolls as one page. The bar and its slots never move, and nothing scrolls by itself. "More below" uses its 48px row above the bar whenever a note would sit under it. The live words stay below the notes, as in the phone layout, except at STOP, where they hide as before. The card's heading stays in the first view because the page opens at the top.
- **"More below" on the call screen (phones and tablets):** it is always the 48px row above the bottom bar, never the floating pill, whenever any words would sit under it (card words, notes or live words).
- **Top bar during a call at 320px and 200% (reminder of the earlier rule):** the bar stays one 72px row. Drop the mark first; if "Listening · 0:01" and "Aa" still don't fit, the status words use the Small size. The status never goes on a second line above or below "Aa".
- **Space above the fixed buttons:** when scrolled to the end, the last note ends 16px above the first button (tablet and phone).
- **Status words in the one-row top bar at narrow widths and large text:** after the mark is dropped and the Small size is used, the status ("Listening · 0:01") stops growing at the size where "Listening · 00:00" fits with at least 8px before "Aa" (about 30px at 320px and 200%). The size is set for a five-character time from the start, so it never changes during a call. Time digits use tabular figures. The word, the dot and the time always stay. It never gets smaller than its 100% size.
- **STOP card taller than the space above the "More below" row (tablet 1000x630 and similar):** keep 24px of page colour above the row. That band is opaque and takes taps without doing anything, so nothing under it can be pressed. "This is a false alarm" may be cut by the band on the first view, as any scrolled content is. After "More below" it shows whole with 24px clear. Safety wins over a whole first view: a press aimed at "More below" must never land on the link that takes a STOP away.
- **STOP red in high contrast:** `--hc-stop` #981B12 replaces `--c-stop` #B42318 everywhere STOP red is used (the STOP card, the red "I hung up", the STOP tag on notes, the STOP dot in My calls, the saved "Scam warning" card). White on it is 8.4:1, and the red STOP tag on the sunken note background (#EFECE5) is 7.1:1, so both reach 7:1. Normal contrast keeps #B42318.
- **Link under a card's words (every card, every size):** 16px between the card's last line of words and a text link inside the card, the same as between words and a button. The link's 48px press area may reach into that gap. Seen on the saved call that was never checked ("Show everything that was said").
- **Be careful during a call, order inside the card (every size):** heading "Be careful", then the line that says what to do ("Please ask who they are" and the like), then the quote and "Real companies don't rush you like this.". This follows STOP, where "Hang up now." comes right under STOP. On phones, the what-to-do line must be whole in the first view at every text size, like "Hang up now.". If it still isn't whole after the new order, the short-screen STOP rule applies to Be careful too: any button in the upper slot moves into the card under the words, and only the end slot ("Stop listening") stays pinned. "More below" is not enough for this line. Exception, where the whole line is taller than the first view (360x640 at 200%, 320x568 at 175% and 200%, and anything smaller): the first sentence of the what-to-do line (in English "Don't give out any information.") must be whole above the "More below" row, and the rest of the line, the quote and the reason follow under the row. Nothing else gives way.
- **Short-screen STOP for any phone (accepted):** the short-screen STOP layout ("Call Sarah" in the card, only "I hung up" pinned) applies on any phone and at any text size where "Hang up now." wouldn't be whole otherwise, not only under 600px tall.
- **STOP card at 320x500, 200%:** stays as built (top padding 12px from the narrow-phone rule). Every letter of "Hang up now." is whole with 8px clear of the "More below" row; only the empty line space under the letters reaches under it, which is fine. Rule: letters must be clear of the row, not the line box.
- **Helper answer page on laptop and tablet:** the two buttons sit side by side, main first, 280px each with 16px between them, as on the microphone step it follows. On phones they stay stacked in the pinned bar.
- **Privacy "Last updated [date]":** the builder fills in the real date on the day the page goes live, in English and French (privacy-text.md, top). "[date]" must never reach the live site.
- **Be careful first sentence on the shortest phones (320x500 and 320x530 at 175%+, Spanish at 320x568 200%, and any size where the first sentence's letters would reach under the "More below" row):** no word may be cut. Step 1: the card's words (heading, what-to-do line, quote, reason) stop growing at the largest text size where the first sentence's letters are whole above the row, never smaller than their 150% size (this is the usual cap: text stops growing, it never shrinks below what the person had at 150%). Step 2, only if step 1 at the 150% size is still not enough: the 8px gap under the heading goes to 0 and the heading's line height to 1.1. If it still doesn't fit after that, tell me the size and the shortfall; don't cut. Padding stays at 12px. The text size the person chose stays in effect everywhere else on the page and returns in the card as soon as Be careful ends.
- **Summary view with no summary points (saved call, every size):** the Summary view is never empty. Under the switch (on laptop, in the left column under the title), one Body line in muted ink: "I have no notes for this call. Please read Everything said." French: « Je n'ai pas de notes pour cet appel. Veuillez lire Tous les mots. » Spanish: "No tengo notas de esta llamada. Por favor, lea Todo lo dicho." (use the app's own tab names if they differ). No heading, no card. It doesn't show when there is at least one point, warning sign or to-do.
- **My calls search on narrow screens:** when the search field would be narrower than 200px beside "Clear" and "Close", the field takes the full width on its own line. "Clear" and "Close" go on the next line, aligned right, in the same order and with the same space between them as on the wide layout, starting 8px under the field. Their 48px press areas must not overlap the field's. Everywhere else, the layout stays as it is.

### Alarm panel (private, issue #597)
- **Who and where:** people with access to the Vercel project, after Vercel's own sign-in (the page can't tell who is looking, so it names nobody). Not linked from the app, not in Help, no footer, no privacy notice, hidden from search engines. It uses the V5 parts only: same type, sizes, colours, card and list rows. No new colours.
- **Not allowed in:** Vercel sends visitors who aren't signed in to its own sign-in page; that's fine. If the protection can't be confirmed, or on the public site, show the app's normal "Page not found" page. Nothing on it may hint that a private page exists.
- **Top bar:** the mark and "My Call Helper", then on the right "Text size" only (there is no Sign out: the sign-in belongs to Vercel). No "Help" and no "My calls".
- **Layout:** one 840px column centred on laptop and tablet, like My calls. Full width with 24px sides on phones. Nothing is pinned. Long lists scroll, with the usual "More below" rules.
- **Top of the page:** Display title "Alarms". Under it, a Small muted line: "Updated 9:02 AM, Thursday, December 31 (Bangkok time)". Then the "Refresh" text link, 48px press area. Times on this page are always Bangkok time, wherever the owner is. If the data is older than the freshness limit (the planner sets it; 15 minutes unless they say otherwise), the line is replaced by a white card with an ink edge and the "!" mark: title "This list may be out of date", body "It was last updated 8:12 AM, Thursday, December 31 (Bangkok time). Please press Refresh." The card has the "Refresh" button (white).
- **The list:** one white grouped list with hairline lines between rows, newest first by last time seen. Each row, top to bottom:
  1. The state, as a pill with a dot and words. "Works again": green dot, ink words. "Only the backup works": the Be careful amber background and edge, ink words. "Not known yet": white with an ink edge, grey dot, ink words. Never red: red stays for STOP.
  2. What failed, Title size, in plain words: what it affects, then what happened. For example "Scam checks during calls: too many requests". The builder makes one plain sentence for each allowlisted alarm kind, and I check the list once.
  3. Small muted line: the provider and the code, for example "Nexus · 429". For our own hourly limits, which have no code: "Our own hourly limit". One row is one kind of alarm for one task, so scam checks and summaries get separate rows.
  4. Small line, tabular figures: "First seen Dec 30, 11:42 PM · Last seen Dec 31, 8:55 AM · 37 alarms". Today and Yesterday as elsewhere ("Today, 8:55 AM"). On phones the three parts stack on three lines without the dots. "1 alarm" for one. At the limit: "999 alarms or more". It counts recorded alarms, not failed calls, and must never say "calls".
  5. Only for "Works again", if the time is known: Small line "First seen working again Today, 8:58 AM". Never "since": we don't know it worked without a break.
  Rows aren't buttons and open nothing. A row has 24px padding at the top and bottom, 16px between its parts.
- **What the three states mean, on the page:** under the list, a Small muted paragraph: "Works again: the same service answered correctly after the alarm. Only the backup works: the backup answered, but the main service hasn't shown it works yet. Not known yet: nothing since the alarm has shown whether it works."
- **No alarms:** in place of the list, a plain line in Body size. In the first 30 days after the panel goes live: "No alarms since recording began on Thursday, December 31." (the real start date). After that: "No alarms in the last 30 days." The updated line stays above it.
- **Alarms can't be read:** never show an empty list. In place of the list and the updated line, the problem card: title "I can't read the alarms right now", body "This doesn't affect calls or emails. Please try again in a few minutes.", button "Try again" (white). If an older list is still on screen (Refresh failed), there is ONE card, not two: the problem card with title "I can't read the alarms right now", body "This doesn't affect calls or emails. The list below is from 9:35 AM, Thursday, December 31 (Bangkok time) and may be out of date. Please try again in a few minutes." (the real time of the old list), and the button "Try again" (white). No out-of-date card, and no updated line above it. The old list follows under the card, unchanged.
- **Never on the page:** anything from a call (names, numbers, words, emails, ids, error texts). Only the allowlisted fields above.
- **Text size and high contrast:** as on every page. At 200% on phones, the pill may wrap. What failed wraps too and never breaks inside a word.
- **Alarm panel sentences (final, one per row):** Nexus · 429: (1) "Scam checks during calls: too many requests" (2) "Call summaries: too many requests". Nexus · 402: (3) "Scam checks during calls: paid usage used up" (4) "Call summaries: paid usage used up". Our own hourly limit: (5) "Scam checks during calls: hourly limit reached" (6) "Backup scam checks: hourly limit reached" (7) "Starting to listen: hourly limit reached" (8) "Call summaries: hourly limit reached" (9) "Backup call summaries: hourly limit reached" (10) "STOP emails to helpers: hourly limit reached" (11) "Summary emails to helpers: hourly limit reached" (12) "Helper invitations: hourly limit reached" (13) "Helper answers (yes, no or stop): hourly limit reached" (14) "Checking whether a helper said yes: hourly limit reached" (15) "Opening a helper's invitation link: hourly limit reached".
- **Alarm panel fixes after the first pictures (PR 599):** (a) "More below" is always the 48px row on this page, never the floating pill, because every line here is information (the pill covered "Nexus · 429", state pills, the out-of-date card's words and its Refresh button). (b) The top bar follows the one-row rule in every state, the failure state included: at 390 and 200%, "My Call Helper" and "Text size" overlapped; it must be the mark and "Aa" there, as in the other states. (c) The state pill's dot grows with the text size (8px at 100%, scaled the same as the pill's words), so it never looks like a speck at 200%.
- **Listening ended early (the speech service ended the session before 45 minutes):** title stays "I've stopped listening for now". Body: "My listening stopped earlier than it should have. Your notes and the words so far are kept. Please press Start again to keep going." Button "Start again", as today. The 45-minute words stay only for the real 45-minute end.
- **Our own limit on new calls reached (Start):** title "I can't start listening right now". Body: "A lot of people are using My Call Helper at the moment. Please try again later. If you're on a call now and something feels wrong, please hang up and call back on a number you trust." One button, "Try again" (white), plus the page's usual way back. Never mention the internet in this case.
- **Started listening too often on this device (6 starts in 10 minutes):** title "I can't start listening right now". Body: "Listening was started many times in the last few minutes. Please wait up to 10 minutes, then press Try again. If you're on a call now and something feels wrong, please hang up and call back on a number you trust." One button, "Try again" (white). The many-people words above are only for the app's hourly or daily limit.
- **A limit refuses a restart during a call (after Try again or Start again):** not the internet card and not "Something went wrong on our side". Title "I can't start listening again right now". Body, case A (this device, 6 starts in 10 minutes): "Listening was started many times in the last few minutes. Please wait up to 10 minutes, then press Try again. I can't give advice right now. If you're not sure about this call, please hang up and call back on a number you trust." Case B (the app's hourly or daily limit): "A lot of people are using My Call Helper at the moment. Please try again later. I can't give advice right now. If you're not sure about this call, please hang up and call back on a number you trust." Button "Try again", as on the other problem cards; same place and look as those cards. Notes and words so far stay.
- **Refusal cards, button order (first start refused):** "Close" ends, so it sits in the fixed end slot: on phones at the bottom with "Try again" above it, on laptop "Try again" first and "Close" under it, as built. Both white; "Close" stays (it's the page's way back). This changes today's phone order.
- **Refused restart while STOP shows:** the existing "I can't hear the call" row with "Try again" and "What to do" is right; STOP is never displaced. "What to do" opens the sheet with the refusal card's own words (case A or B) at the top. Screen readers hear the full title, as built.
- **Early end card:** the small extra line "If you're not sure about this call, please hang up and call back on a number you trust." is accepted.
- **First start refused by a fault on our side (not internet, not a limit):** title "I can't start listening right now". Body: "Something went wrong on our side. Please try again in a few minutes. If you're on a call now and something feels wrong, please hang up and call back on a number you trust." Buttons "Try again" and "Close", both white, in the order above.
- **What to do sheet with refusal words:** 8px between the sheet title and the refusal words, the same as between a card's title and body. In a refusal case (limit A or B, or a fault on our side), the four numbered steps (speaker, volume, phone next to the screen, microphone) are left out, because they can't fix it; "Read all help" stays. Button order stays as built: on phones "Back to the call" above "Try again" (main button last), on laptop "Try again" first.
- **Practice call refused at its first start (limit A or B, or a fault on our side):** title "I can't start the practice call right now". Bodies: A: "The practice call was started many times in the last few minutes. Please wait up to 10 minutes, then press Try again." B: "A lot of people are using My Call Helper at the moment. Please try again later." Fault: "Something went wrong on our side. Please try again in a few minutes." No "If you're on a call now…" sentence here: the practice call doesn't use the microphone and isn't a real call. Card, place and buttons stay as today.
- **Practice call refused after it dropped halfway (Try again refused):** same bodies, but the title is "I can't continue the practice call right now".
