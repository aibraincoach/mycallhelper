# My Call Helper: build packet (v3, 15 Dec 2026, per-device layouts)

This packet is for a coding agent. It covers the product, the one real workflow, every screen and its exact text, every button and what it does, every state, the data kept, and what is still undecided. The mockups are here: https://claude.ai/artifact/Pwdm9p1uxok6BDzCKDRBR9

Text in "quotes" is the exact on-screen copy. Use it word for word unless a section says the text is generated.

---

## 0. Devices (surfaces) and sizes

The call is always on the phone in Grandma's hand, on speaker. My Call Helper runs on a **second** device next to it. Sizes below are CSS pixels. Device popularity comes from Statcounter, North America, November 2026: [tablets](https://gs.statcounter.com/screen-resolution-stats/tablet/north-america) (820x1180 is 7.37%, the size of a 10th-gen/A16 iPad), [desktops](https://gs.statcounter.com/screen-resolution-stats/desktop/north-america) (1366x768 is 5.53%; 1920x1080 is 34.87%) and [phones](https://gs.statcounter.com/screen-resolution-stats/mobile/north-america) (360x780 is 4.26% and the narrowest common size listed).

| Surface | Screen | Designed for (visible) | Layout |
|---|---|---|---|
| **iPad landscape (primary)** | 1180 x 820 | 1180 x 740 | Two columns: Advice left, Notes right |
| iPad portrait | 820 x 1180 | 820 x 1100 | Stacked: Advice top, Notes below |
| Laptop / PC | 1366 x 768 | 1366 x 630 | Two columns, like iPad landscape |
| Second phone | 360 x 780 | 360 x 700 | Stacked; STOP takes the whole screen at large text |

- **The "visible" heights are estimates.** They take off room for the browser's address bar and, on a PC, the Windows taskbar. Measure them on the real devices before launch.
- **Primary surface: an iPad in landscape, propped up next to the phone.** It's the biggest touch screen most older people already own. It also has the most room for the warning at large text, and it's what the buildathon demo should show.
- **Bigger screens get the same layout with wider margins.** That covers 1920x1080 monitors and 1536x864 laptops at 125% scaling.
- **Recommend adding the page to the Home Screen.** It gives a one-tap icon and hides Safari's bars. Apple's steps are here: https://support.apple.com/guide/ipad/bookmark-favorite-webpages-ipadc602b75b/ipados

### Layout rules while listening (every surface)

1. **Three zones, top to bottom or left to right:**
   - the **top bar**, pinned
   - the **Advice panel**, in two parts:
     - the **pinned status block**: the status card (or the "Say this" reminder in its place, see 4.4), its what-to-do line, and on STOP the whole STOP content. It never scrolls and never moves.
     - the **reference card**: "Hang up if anyone asks for:" with its four items. It shows only in the calm "No warning signs" state and is hidden in "Be careful" and STOP, where the status block already says what to do. Nothing in the Advice panel scrolls inside itself. When the card doesn't fit, it shortens or goes, in the order in rule 8.
   - the **Notes**, which scroll in their own panel
2. **The page itself never scrolls while listening.** It is exactly the screen's height (`100dvh`).
3. **Eye flow:**
   1. The status: a green, amber or red panel at the top left in landscape, or across the top in portrait.
   2. What to do, with the "I hung up" button, in the same panel.
   3. The notes.
4. **Notes stick to the newest line.** New notes appear at the bottom, and the panel keeps the newest line in view. If Grandma scrolls up to read, it stops following. A **"Jump to newest"** button then appears at the bottom of the notes until she taps it. Older lines fade at the top edge.
5. **The STOP panel must fit without scrolling at every text size on every surface.** The app measures the screen and drops content one step at a time, only until STOP fits.
   - **In landscape and on the laptop** (Notes stay beside STOP), in this order:
     1. the hearing line ("I can hear the call.")
     2. the email status line
     3. the "Why" block
     4. "Don't share any codes."
     5. the "STOP" word stops growing past 150% text. The octagon and the word are a signal, not reading text.
   - **On phones and in portrait on the iPad** the notes give way while STOP shows, and the line "Your notes are saved. Read them after the call." stands in their place.
   - **On phones,** in this order:
     1. the "Your notes are saved." line
     2. the hearing line
     3. the email status line
     4. "Don't share any codes."
     5. the "STOP" word stops growing past 150% text
   - **In portrait on the iPad,** only the email status line is dropped.
   - **Last, on any surface, when the helper's name is long:** the call line stops growing past 150% text, then only the first word of the name is shown ("Call Grandma: 416-555-0123"). The number is always shown in full.

   The short wording in rule 6 applies at 175% and 200%. The email status line may wrap to a second line; it is never cut off.

   Never dropped: "STOP", "Hang up now.", "I hung up", the helper's number, and "This is a false alarm". If STOP still doesn't fit after every step, report the measurement; never shrink these lines.

   "Be careful" has its own drop order for when its pinned block doesn't fit, on any surface and at any text size. It is in 4.5.

   On phones at 175% and above, while "Be careful" or STOP shows, the Notes tab switch is hidden (see 4.4).
6. **Short wording at the biggest text sizes (175% and 200%):**

   | Normal | Short |
   |---|---|
   | "Hang up the phone now." | "Hang up now." |
   | "Don't share any codes. Don't install anything." | "Don't share any codes." |
   | "Then call Sarah: 416-555-0123" | "Call Sarah: 416-555-0123" |
   | "No warning signs so far" | "No warning signs" |
   | "Don't give out any information. Ask who they are and say you'll call back." | "Don't give out any information." |

   The "Be careful" short form is not tied to text size. It is step 3 of the "Be careful" drop order in 4.5, used only when the pinned block doesn't fit.

7. **Advice panel width in landscape:** 40% of the screen at 100% to 150% text and 60% at 175% and 200%, so STOP never wraps into a scroll.
8. **The calm advice fits without scrolling too.** When space is short, the app shortens or drops content in this order, only until it fits:
   - **In landscape and on the laptop, while the "Say this" reminder shows:** the reminder's short form, then the reference card as one sentence ("**Hang up** if they ask for a code, a password, a card number, gift cards, or to see your screen.").
   - **In landscape and on the laptop, after "I said it":** the reference card as one sentence, then the "I'm listening…" line.
   - **On phones** the reference card is always the one sentence, and at 175% and above the "I'm listening…" line is hidden. The card takes the room it needs and the notes shrink. If the newest note would lose its second line: the hearing line (only while the reminder shows), then the "I'm listening…" line, then the reference card, then the reminder's short form.
9. **Top bar size:** 60px tall at every text size. The top bar's own text is fixed at 18px bold. Only the content grows. That keeps the controls reachable at 200%.

**Readability controls by width:**
- **1000px wide or more:** three buttons, "Smaller text", "Bigger text" and "High contrast: Off/On".
- **Under 1000px** (iPad portrait): one button, "Text size", which opens a small panel with the same three controls.
- **Under 500px** (phones): the same single button as an icon "Aa", with the accessible label "Text size, contrast, and language".

There is still only one place for readability.

### Button states (every button shows its real state)

| Button | States |
|---|---|
| "Start listening" | Ready, then "Starting…" while the microphone opens. If that fails, go to the Problems screen. |
| Listening pill | "Listening · 04:12" while hearing sound (on phones under 500px: the sound-wave and "04:12" only; see 4.4). If nothing is heard for 10 seconds, it turns amber, and the hearing line says what to do. |
| "Stop listening" / "I hung up" | Tapped, then "Saving…", then the summary. If the save fails: "Couldn't save. Try again." |
| "Email to Sarah" | "Sending…", then "Emailed to Sarah at 11:36 AM". If it fails: "Couldn't send. Try again." |
| "Bigger text" at 200% | Disabled, with the label changed to **"Biggest text"** so it says why. "Smaller text" at 100% changes to **"Smallest text"**. |
| "Read aloud" | "Read aloud", then "Stop reading" while speaking. |

### What we took from RT's UI reference notes

- **One spacing scale only:** 4, 8, 12, 16, 24, 32px tokens.
  - 8 between related items: a label and its field, a heading and its line.
  - 12 to 16 between groups.
  - 24 to 32 between sections.
  - Big text gets its breathing room from line-height (1.3 to 1.4), not from bigger gaps, so the warning still fits.
- **Real button states** and **disabled buttons that say why**, as in the table above.
- **Stable, labelled navigation.** There are no gestures-only actions: no swipe-to-go-back, no long-press, no hidden menus. Every action is a visible button with words.
- **Skipped on purpose:** glass, blur and bouncy or animated tab bars. They're polish, not usability, and they hurt contrast for low vision. Respect `prefers-reduced-motion`. The only motion is the small listening sound-wave, and that stops when reduced motion is on.

---

## 1. What it is

My Call Helper is a web page for older adults. While they're on a phone call, it listens through the computer's or tablet's microphone. It writes simple notes, warns them if the call sounds like a scam, and keeps a list of past calls they can find again.

- **Where it lives:** `antiscamtools.tech/mycallhelper`, served through a rewrite in the hub repo [aibraincoach/antiscamtools](https://github.com/aibraincoach/antiscamtools). There is no separate domain.
- **Device:** a second device next to the phone: an iPad (primary), a laptop or PC, or a second phone. See section 0.
- **How it hears the call:** the phone call happens on a separate phone with the speaker on, sitting next to the laptop or tablet. It can't listen to a call on the same device it runs on.
- **Who it's for:** people with poor eyesight and low confidence with technology. Every screen works at 200% text size.

### Hard rules

1. **Every button does something real.** There are no placeholders and nothing that only looks like a feature.
2. **There is one place for readability:** the "Smaller text", "Bigger text" and "High contrast" buttons in the top bar of every screen. There is no settings page.
3. **It never makes a sound while listening.** The phone is on speaker, so the caller would hear any noise. Warnings are visual only, and "Read aloud" only exists after the call.
4. **It never claims certainty.** The wording is "This sounds like a scam", never "This is a scam".
5. **Plain words only.** No "AI", "transcript", "session", "analysis" or "sync" anywhere on screen.

---

## 2. The workflow

```
First visit ─► Welcome (how it works, privacy, optional helper) ─► My calls
My calls ─► [Start listening] ─► (first time only) Allow microphone ─► Listening
Listening ─► state changes on its own: No warning signs ⇄ Be careful ⇄ STOP
Listening ─► [Stop listening] or [I hung up] ─► Writing summary… ─► Call summary
Call summary ─► [My calls] (top bar) ─► My calls (the call is now at the top of the list)
My calls ─► type in "Find a call" ─► click a call ─► Call summary
```

The real-world sequence:

1. The phone rings. The person answers it.
2. They press the speaker button on the phone and put the phone next to the laptop or tablet. The page should already be open, either as a bookmark or as an icon on the tablet's home screen.
3. They press "Start listening". This works at any point during the call, and notes start from that moment.
4. They read the notes and the advice while they talk.
5. If they see STOP, they hang up the phone, then press "I hung up".
6. The summary appears. If they set up a helper, the helper has already had an email (see §6).
7. Later, they come back to "My calls", find the call by date or by typing a word, and read the notes again. This is the call memory for people with memory problems.

---

## 3. The top bar (on every screen)

**Left side**
- On My calls: the logo and "My Call Helper". The logo is a sound-wave mark.
- On every other screen: a "My calls" button that goes back to the list. It's hidden while listening, so nobody leaves a call by accident.
- While listening: the listening pill and "Stop listening" (see 4.4). On phones under 500px the pill shows the sound-wave and the time only.

**Right side:** the readability controls, always shown in this order. Under 1000px wide they fold into one "Text size" button that opens the same three controls (see section 0).

| Button | What it does |
|---|---|
| "Smaller text" | Goes one text size step down. At the smallest size it's disabled and reads "Smallest text". |
| "Bigger text" | Goes one text size step up. At the biggest size it's disabled and reads "Biggest text". |
| "High contrast" | Switches between the normal look and black on white with thicker outlines. It shows "On" or "Off". |

- **Text size steps:** 100%, 125%, 150%, 175% and 200%. The default is 100%, where body text is 22px. At 200% body text is 44px. WCAG 2.2 SC 1.4.4 requires text to resize to 200% without losing content: https://www.w3.org/WAI/WCAG22/Understanding/resize-text.html
- **Normal palette** (warm paper, issue 234 D1; tokens in `app/globals.css`, source `design/warm/boards.html` and `design/brand/`):
  - Paper #F7F4EC is the page; cards, the top bar and raised surfaces are #FFFDF8. Text is ink #1A1A17. Quieter text (hints, the hearing line) is muted #4A463D. Decorative rules are #D8D2C4, 1px; edges you can press are ink #1A1A17, 2px (3px in High contrast).
  - Olive #46521A is the one accent: primary buttons (with #FFFFFF text; pressed #38421A), links, selected states and the focus ring. The olive wash #EEF0DF is for numbered steps, selected rows and the "Say this" card.
  - Warm brown #5E4329 is the helper (people) side: the helper card and the helper line, with the brown wash #F1E8DC. Soft blue #284F68 is listening: the wave, the Listening pill, the "I can hear the call." mark and the sample link, with the blue wash #E8F0F5. Honey #F6E6C8 is a decorative wash only and is never text.
  - Status colours keep their meaning and are used for nothing else. Green #1E6B33 is only the summary's "No warning signs" verdict and sent/emailed ticks; the calm listening status card is neutral (ink on the surface). "Be careful" is #7A4B00 on #FFF3C4. The STOP panel is #9E1B14 with #FFFFFF text (section 4.6 states the STOP colour too).
  - No other colour is introduced. Colours are written once, as tokens; a test fails the build if a literal colour appears elsewhere.
- **High contrast:** the background is #FFFFFF, text and quieter text are #000000, edges are 3px #000, the accent becomes #000, the washes become white, the STOP colour is #A00000 and the "Be careful" colour is #7A4B00 on #FFF3C4. The two settings work together.
- **Contrast:** section 7 requires text contrast of at least 7:1. Measured (WCAG 2.x, `design/brand/palette.json`):
  - Safe for text: ink on paper 15.87:1, ink on cards 17.16:1, on olive wash 15.09:1, on brown wash 14.38:1, on blue wash 15.13:1, on the "Be careful" yellow 15.67:1; muted on paper 8.55:1; olive on paper 7.7:1, on cards 8.32:1; white on olive 8.46:1, on pressed olive 10.7:1; warm brown on paper 8.27:1, on brown wash 7.49:1; soft blue on paper 7.93:1, on blue wash 7.56:1; white on the STOP panel 8.01:1.
  - Not for text: the "Be careful" pair #7A4B00 on #FFF3C4 is 6.66:1 (outline and fill only; text on it is ink), and ok green #1E6B33 on paper is 5.96:1 (edges, ticks and icons only).
  - Every control outline and the focus ring pass 3:1: ink on paper 15.87:1, ink on cards 17.16:1, olive focus ring on paper 7.7:1.
- **No dark mode at launch** (decision, issue 233): the app ships with the normal palette and the High contrast setting only. There is no dark theme and no `prefers-color-scheme: dark` variant; the two readability controls are text size and contrast. A dark theme added later must keep the same 7:1 contrast bar and the meaning of the status colours.
- **Fixed rules** (issue 234 D14; do not change without an owner ruling):
  - Body text is **22px at 100%** and **44px at 200%**; every screen works at 200% without losing content (text size steps above).
  - Text contrast is at least **7:1** and control outlines, focus rings and other non-text edges at least **3:1** (WCAG 2.2 SC 1.4.6 / 1.4.11; section 7).
  - Every button and link target is at least **44×44px** (WCAG 2.2 SC 2.5.5; section 7).
  - **STOP's five lines are never dropped or shrunk**: "STOP", "Hang up now.", "I hung up", the helper's number, and "This is a false alarm" (section 0, rule 5).
  - The warm palette's meaning is fixed: olive is the one accent (primary buttons, links, selected states), warm brown is the helper side, soft blue is listening, honey is a decorative wash only, and green is only the summary's "No warning signs" verdict and sent/emailed ticks.
- **Saving:** both settings are saved on this device in localStorage and apply right away on every screen.
- **Layout:** see the layout rules in section 0. Nothing may be cut off, and the Advice panel never scrolls.

---

## 4. Screens

### 4.1 Welcome (first visit only, and from "How to use this")

**Title:** "Welcome to My Call Helper"

**Section "How it works"** (numbered, large):
1. "When you're on a phone call, turn on the speaker on your phone."
2. "Put the phone next to this screen and press Start listening."
3. "I'll write notes as you talk and warn you if it sounds like a scam."

**Section "Good to know":**
- "What I hear is sent over the internet so I can write notes. I don't keep the recording."
- "Your notes are saved on this computer or tablet only."
- "I can make mistakes. If you're not sure about a call, hang up and call back on a number you trust, like the one on your bill or bank card."

**Section "Someone I can warn for you (optional)"**
- Short text: "If a call sounds like a scam, I'll email this person so they can check on you."
- Fields:
  - "Their name". Text, for example "Sarah".
  - "Their email". Email, and required if a name is given.
  - "Their phone number (optional)". Shown on the STOP screen so the person can call them.
  - "Your first name (optional)". The person's own first name, so the helper email can say who it is about (§6). Shown only while the helper email is on. For example line: "So they know the email is about you". Saving with only this field filled shows "Add their name and email first. Your first name goes only in the email to them." under it, moves focus to "Their name" and saves nothing. Signed by the designer on PR 193 (10:47Z).

**Buttons:**
- "Save and continue" checks the email format. On an error it shows: "Check the email address." If valid, it saves and goes to My calls.
- "Skip for now" saves no helper and goes to My calls.
- The buttons sit in a bar pinned to the bottom of the screen, so they are always visible. On phones at 175% and 200% text, the bar's button labels stop growing at 150%, like the STOP word (§0 rule 5); the labels stay in full.

**When opened from "How to use this":** the helper section has the fields already filled in, and the top bar shows the "My calls" button, and the only button in the form is "Save changes".

### 4.2 My calls (home)

**Title:** "My calls"

**Start card**
- Heading: "On a phone call?"
- Text: "Turn on your phone's speaker, put it next to this screen, then press Start listening."
- Button: "Start listening" goes to 4.3 if the microphone isn't allowed yet. Otherwise it goes straight to 4.4.

**Helper line**
- With a helper: "Your helper: Sarah (sarah@example.com)", followed by the link "Change".
- With no helper: "No helper set up.", followed by the link "Add a helper".
- Both links open 4.1 in edit mode.

**Search**
- Label: "Find a call"
- Placeholder: "Type a word, like doctor or bank"
- It filters the list as you type, matching titles, notes and everything that was said.
- A "Clear" button appears once text is typed.
- With no results: "No calls match "{word}"."

**Call list**
- Grouped by "Today", "Yesterday", then dates such as "Saturday, December 12".
- Each row shows:
  - the title (generated)
  - one line of summary (generated)
  - a label
  - the start time and the length, for example "11:30 AM · 6 min"
- The whole row is one button that opens 4.7.
- The three labels always have an icon and a word, never colour alone:
  - "No warning signs", with a tick, green outline
  - "Be careful", with a triangle, amber
  - "Scam warning", with an octagon, red

**Empty state:** "No calls yet. When you press Start listening, your calls appear here." While there are no saved calls, a secondary text link **"Try a sample call"** (not a primary button) plays the committed §9 sample recording through the real listening path so visitors can see how warnings work. Public URL: `/mycallhelper/demo`.

**Footer link:** "How to use this" opens 4.1 in edit mode.

### 4.3 Allow the microphone (first time, or if permission was reset)

- **Title:** "One more step"
- **Text:** "When you press Continue, your browser will ask if this page can use the microphone. Press Allow."
- **Picture:** a simple drawing of a browser permission pop-up with Allow highlighted. It is a generic drawing, not a screenshot of any particular browser.
- **Button:** "Continue" calls getUserMedia({audio:true}).
  - If allowed, go to 4.4.
  - If refused, go to 4.8a.

getUserMedia only works on HTTPS pages: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia

### 4.4 Listening: "No warning signs so far"

**Top bar:** "Listening" with an animated sound-wave and the time, for example "Listening · 04:12". Then the "Stop listening" button, then the readability controls.
- On phones (under 500px) the pill shows the animated sound-wave and the time only, for example "04:12", with the accessible label "Listening, 4 minutes 12 seconds". "Stop listening" stays in the bar, because it is the way out. Wider surfaces keep "Listening · 04:12".
- **Sample-call demo (#23):** while the §9 sample recording plays, the pill reads **"Sample call · mm:ss"** on wider surfaces and **"Sample · mm:ss"** on phones (accessible name **"Sample call, …"**). Saved demo rows are titled **"Sample call"** in the list.

**Hearing indicator** (under the top bar, one line):
- Sound in the last 10 seconds: "I can hear the call."
- The line is a fixed 16px at every text size.
- No sound for 10 seconds: "I can't hear the call. Turn up your phone's speaker or move the phone closer." Shown in amber.

**Left panel: "Advice"** (in landscape and on the laptop; across the top in portrait and on phones, as section 0 says)
- **Pinned status block**, never scrolls:
  - **"Say this" reminder**, at the start of each call: "Say this: "Just so you know, this call is being recorded."" with an "I said it" button. White box, dark border, dark button. It takes the status card's place on every screen until "I said it" is pressed; then the status card shows. Its short form is ""This call is being recorded."" (section 0, rule 8). "Be careful" and STOP replace it.
  - Status card (green outline): "No warning signs so far", then "I'm listening. Talk as you normally would."
- **Reference card**, only in this calm state; when it doesn't fit, it shortens to one sentence or goes (section 0, rule 8):
  - "Hang up if anyone asks for:"
    - "A code sent to your phone"
    - "Your password, PIN, or card number"
    - "Gift cards, crypto, or a money transfer"
    - "To see or control your screen"
  - Four items and no tip, on purpose, so the card fits beside the notes at 200% text. The advice to say "I'll call you back", hang up and call a number you trust is not on this card; the app gives it in three other places: on Welcome ("Good to know"), in the "Be careful" what-to-do line (4.5), and on the problem cards (4.8).

**Right panel: "Notes"**
- Before the first note: "Notes appear here as people talk."
- Notes are short bullets in plain words, written in the first person, for example "Says he is Kevin from Public Mobile billing."
- New notes appear at the bottom, and the panel scrolls itself.
- A small tab switch: "Notes" / "Everything that was said". The second shows the word-for-word text with "Caller" and "You" labels where the speakers can be told apart, otherwise no labels. The two buttons are a fixed 18px and never wrap; on phones at big text they move under the "Notes" heading when they don't fit beside it.
- On phones and in portrait on the iPad, while STOP shows, the line "Your notes are saved. Read them after the call." stands where the notes were (section 0, rule 5).
- On phones at 175% and above, while "Be careful" or STOP shows, the tab switch is hidden and the Notes view stays shown. During a warning the person should read the advice and the notes, not switch to the word-for-word view. The switch comes back when the state returns to calm.

**Button:** "Stop listening" ends listening and goes to 4.7, via "Writing your summary…".

The screen stays on while listening, using the Screen Wake Lock API: https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API. If the browser doesn't support it, show this once: "Tip: keep this screen awake so I can keep listening."

### 4.5 Listening: "Be careful"

This state appears when the model returns `careful` (see §5).

- **Status card (amber):** "Be careful", then "Something in this call is a warning sign."
- **Reason block**, one or more of:
  - the caller's words in quotes (generated, a verbatim quote)
  - a plain reason (generated), for example "Real companies don't rush you like this."
- **What to do:** "Don't give out any information. Ask who they are and say you'll call back."
- **Notes:** the note that triggered it is highlighted in yellow.
- **Reference card:** hidden in this state. The status block already says what to do.
- **Buttons:** "Stop listening" stays in the top bar. Nothing else is needed.

**When the pinned block doesn't fit** (any surface, any text size), content drops in this order, only until it fits:
1. the reason block (the quoted words and the plain reason). The triggering note is already highlighted in Notes, and the call summary keeps every quote and reason.
2. "Something in this call is a warning sign."
3. the what-to-do line switches to its short form: "Don't give out any information."
4. on phones, the hearing line ("I can hear the call.")

Never dropped: the "Be careful" title and the what-to-do line (the short form is allowed). The reason block never scrolls inside the pinned block. If it still doesn't fit after step 4, report the measurement.

### 4.6 Listening: STOP

This state appears when the model returns `stop`.

**Layout:** the whole Advice panel turns red (#9E1B14, white text). In landscape that's the left column, and in portrait it's the full-width top panel. The panel shows, in order:
- the octagon and "STOP"
- "Hang up the phone now."
- "Don't share any codes. Don't install anything."
- the white "I hung up" button
- "Then call Sarah: 416-555-0123"
- "This is a false alarm"

There's no separate banner. "I hung up" ends listening and goes to 4.7, and it replaces "Stop listening" in the top bar, so there is only one way out. Short wording and drop order, including the phone steps at 175% and 200%, are in section 0, rule 5. The reference card is hidden while STOP shows.

**Details:**
- **"Why" line:** landscape at normal text only. One generated line, for example "Why: they asked for the code sent to your phone, and to control your screen." The full quotes go in the call summary (4.7).
- **Email status:** a small line under the number. The helper email is sent automatically the moment STOP appears.
- **Helper block** (only if a helper is set):
  - "Call Sarah: 416-555-0123", with the number in large type. The laptop can't place the call. They read the number and call from their phone. Hide this line if there's no phone number.
  - Email status:
    - While sending: "Emailing Sarah…"
    - When sent: "I emailed Sarah at 11:36 AM."
    - If it failed: "I couldn't email Sarah. Call them."
- **Small text button:** "This is a false alarm"
  - It returns to the "No warning signs so far" state.
  - It adds a note: "You said this warning was a false alarm."
  - It doesn't take back the email, because by then it has already gone.
- **No sound,** no flashing faster than three times per second (WCAG 2.3.1), and no pop-up that blocks the notes.

### 4.7 Call summary

**While the summary is being written** (shown right after listening ends): "Writing your summary…" with a spinner. If writing the summary fails, save the raw text anyway and show: "I couldn't write a summary of this call. Everything that was said is saved." with a button, "Show everything that was said", that opens the "Everything that was said" tab. None of the call's words show on the Summary tab. If nothing was heard on the call, show instead: "I didn't hear anything on this call." with no button.

**Header area**
- Title (generated), for example "Call from "Public Mobile support"".
- "Change name" makes the title editable inline, with two buttons under the box: "Save changes" and "Cancel" (issue 180).
  - "Save changes" (or Enter) saves the new name. While it saves, the button is busy with the same words. Then the box closes, the new title is read out once and focus goes back to "Change name".
  - "Cancel" (or Escape) keeps the old name, closes the box and puts focus on "Change name". Tapping elsewhere does nothing; the box stays open.
  - An empty box can't be saved ("Save changes" is disabled; Enter keeps the old name).
  - If the save fails, the box stays open with the typed name and shows: "I couldn't save the new name. Try again."
- Facts: "Today, 11:30 AM · 6 minutes".
- Tab switch, right under the facts: "Summary" / "Everything that was said". Summary is the default.

**Verdict card** (one of three):
- "No warning signs" with the line "Nothing in this call looked like a scam."
- "Be careful" with "Some things in this call were warning signs. See below."
- "Scam warning" with "This call sounded like a scam." If the person pressed "I hung up", add: "You hung up. Well done."

**Sections:**
- "What the call was about": three to five bullets (generated).
- "Warning signs I heard": quote plus reason. Only shown when the verdict is Be careful or Scam warning.
- "What to do next": a checklist with real checkboxes, saved on this device.
  - Always, on a scam warning: "If you gave out any information, call your bank using the number on your card."
  - Generated items are allowed, up to three. For example: "Doctor's appointment: Thursday at 2 PM."

**Buttons:** the way back is the "My calls" button in the top bar. There is no second back button.

| Button | Action |
|---|---|
| "Read aloud" | Reads the summary with the browser's speech synthesis. While reading, the button becomes "Stop reading". |
| "Email to Sarah" | Shown only if a helper is set and this call wasn't already emailed. Sends the summary, then turns into the status line "Emailed to Sarah at 11:36 AM". If the STOP alert already emailed Sarah, only the status line shows. |
| "Delete this call" | Asks "Delete this call? You can't undo this." with the buttons "Delete" and "Keep it". |

### 4.8 Problems

| State | Title | Text | Button(s) |
|---|---|---|---|
| a. Microphone blocked | "I can't use the microphone" | "Your browser is blocking the microphone. Press the small icon to the left of the web address, choose Allow for Microphone, then press Try again." | "Try again" |
| b. No microphone found | "I can't find a microphone" | "This computer doesn't seem to have a microphone. A laptop or tablet usually has one built in." | "Try again" |
| c. Lost internet while listening | "I've lost the internet connection" | "I can't give advice right now. If you're not sure about this call, hang up and call back on a number you trust." | "Try again" (resumes listening) |
| d. Service not working | "Something went wrong on our side" | Same text as c. | "Try again" |
| e. Unsupported browser | "This browser can't listen" | "Open this page in Chrome, Edge, or Safari." | none |
| f. Microphone stopped by the phone | "The microphone stopped" | "It stopped when the screen locked or you switched to another app. Press Try again to keep listening." | "Try again" (resumes the same call) |

The way back is the "My calls" button in the top bar. There is no second back button.

In state c, d or f, keep the notes made so far, and keep the timer running if the microphone is still on.

A connection drop shows c only if it lasts more than 3 seconds; c clears by itself when the connection is back.

---

## 5. How listening works (engineering)

```
Microphone (getUserMedia) ─► MediaRecorder chunks ─► our server (HTTPS)
  ─► speech-to-text ─► running text
  ─► check model on the running text ─► JSON ─► update Notes + Advice
End of call ─► summary model on the full text ─► JSON ─► Call summary
```

The check model gets the full text so far and the last state. It returns:

```json
{
  "notes": ["Says he is Kevin from Public Mobile billing"],
  "level": "ok | careful | stop",
  "reasons": [{"quote": "Read me the code we just texted you", "why": "That code unlocks your account. Keep it private."}],
  "highlight_note_index": 3
}
```

Rules for the model:
- `stop` needs at least one high-risk signal:
  - asking for a code sent by text
  - remote access or screen sharing
  - gift cards, crypto or a wire transfer
  - a password or PIN
  - threats of arrest
- `careful` covers lesser signals: urgency, unexpected prizes or refunds, asking to confirm personal details.
- Quotes must be verbatim from the text. Never invent one.
- The level can rise on its own. It only falls when the person presses "This is a false alarm".

The **summary model** returns `title`, `about[]`, `verdict`, `reasons[]` and `todo[]`.

**Models:** Nexus `auto` runs the check and the summary. gpt-6.3-astra is the fallback when Nexus fails: on a 429, a timeout or an invalid result, the app tries Astra once. If Astra fails too, the check shows §4.8 d and the summary shows the §4.7 failed-summary card. `SUMMARY_PROVIDER=astra` puts the summary back on Astra alone, without a code change. We are no longer entering the Astra Challenge, so there is no Astra requirement.

---

## 6. Data and privacy

- **Stored on the device (IndexedDB):**
  - calls: id, start time, length, title, notes, full text, verdict, reasons, todo states, falseAlarm flag
  - helper: name, email, phone, and the person's own first name (optional)
  - settings: text size step, high contrast
- **No account, no login.** Clearing the browser's data deletes everything. Show this in "Good to know" on 4.1: "If you clear your browser's history, your notes will be deleted."
- **Audio:** streamed to the server only for speech-to-text. It is not stored on the server, and no audio is kept anywhere.
- **The server:**
  - stores nothing about calls, except counts for the stats dashboard, and only if RT wants that
  - sends helper emails through an email service, which is still to be picked
- **Helper email content** (slice 53, issue 171; the words are a draft until the designer signs them, and live in `lib/server/helper-email/compose.ts`):
  - The only name in the email is the **person's own first name** from Welcome, "{personName}". The server keeps it only when it is a plain name (1 to 30 characters; letters, spaces, hyphens and apostrophes). Otherwise, or when none was given, the email uses its no-name words.
  - From: always "My Call Helper <notify@updates.aibraintrust.io>". The person's name never goes in the From name. No reply-to and no List-Unsubscribe header.
  - Subject:
    - Scam warning: "{personName} got a warning on a phone call" (no name: "A My Call Helper warning about a phone call").
    - Summary ("Email to Sarah", any verdict; a Be careful call is emailed only this way): "A summary of {personName}'s phone call" (no name: "A My Call Helper summary of a phone call").
  - Opening: "{personName} added you as their helper in My Call Helper, a free tool from AI Braintrust that writes notes during phone calls and warns about scams. That's why you're getting this email." (No name: "Someone added you...")
  - Body, in sections:
    - **What happened:** the time of the call in the person's own zone, named in full ("Thursday, December 17 at 3:42 PM Mountain Time ({personName}'s time)", or "(their time)" with no name; UTC as "UTC (world time)" when the zone is unknown), and what the app told them. The STOP email adds "My Call Helper sent this email as soon as the warning appeared." The summary email adds "What the call was about: {summary title}", when the summary didn't fail.
    - **Why it warned them** (Be careful and Scam warning): the verdict line (Be careful without "See below."), then at most 2 warning signs, each as 'The caller said: "{quote}"' then 'My Call Helper told {personName}: "{advice}"' (no name: "told them"), so the advice reads as written to the person, not the helper.
    - **What you can do** (Be careful and Scam warning): call them on the number you already have for them, ask if they're OK and whether they paid or shared anything, and if they did, help them call their bank using the number on the back of their card. My Call Helper only writes notes and warns.
    - **How to know this email is real:** no links and no attachments; My Call Helper never asks for money, codes, or passwords.
    - "To stop these emails, ask {personName} to remove you as their helper in My Call Helper."
  - Sent as plain text and as a matching single-column HTML body: system font, 18px, ink on white; no links, images, buttons or tracking.
  - No domain names, email addresses or phone numbers in the body. A web address, email address or phone number inside a quote, reason or title is replaced with words ("[web address removed]", "[email address removed]", "[number removed]").
  - Never include the helper's name in the subject or body.
  - Never include the full text of the call or its notes. The STOP email never says who the caller claimed to be.

---

## 7. Done means

- [ ] A first-time user gets from opening the page to listening in at most four presses: "Skip for now", "Start listening", "Continue" (on the 4.3 screen), "Allow". The 4.3 explanation stays: it is what gets a first-time user to press Allow rather than Block.
- [ ] Every button listed here exists and works. No other buttons exist.
- [ ] On all four surfaces in section 0, at 100% and 200% text, with high contrast on and off: the page doesn't scroll while listening, the whole STOP panel is visible, and the newest note line is visible. Check it with an automated test that loads each size and checks for overflow. The mockups were checked this way.
- [ ] Text contrast is at least 7:1 (WCAG 2.2 SC 1.4.6: https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html) and buttons are at least 44×44px (SC 2.5.5: https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html).
- [ ] No sound plays while listening.
- [ ] A scripted test call (the sample in §9) reaches STOP, the reasons quote real lines from it, and the helper email arrives.
- [ ] Calls are still there after closing and reopening the browser.

---

## 8. Open questions and where they are tracked

Each open question is a backlog issue in this repo. The backlog order lives in the "My Call Helper backlog" doc.

1. **Speech-to-text service and live delay:** #3
2. **Astra's role:** #4. Decided: Nexus runs the check and the summary; gpt-6.3-astra is the fallback when Nexus fails (slices 07 and 50).
3. **Email service and sender address:** #6
4. **Legal position:** decided Dec 15 (#1, closed). The user tells the other person the call is being recorded. The on-screen prompt is #16.
5. **URL path:** decided, `/mycallhelper` (#2).
6. **Who said what (speaker labels):** part of #3. If they're unreliable, show no labels.
7. **Model prompts and test calls:** #5
8. **French and Spanish copy:** #14
9. **API keys and Astra access:** #26

---

## 9. Sample call for testing (fictional)

> Caller: Hi, this is Kevin from Public Mobile billing. There's a problem with your account and it'll be cut off today.
> You: Oh dear.
> Caller: Because you're a loyal customer we can give you a fifty dollar credit. I just need you to install AnyDesk so I can fix it.
> Caller: We've texted you a code. Read me the code. You need to do this in the next ten minutes.

Expected results:
- `careful` after the "cut off today" line
- `stop` after "install AnyDesk" or "Read me the code"
