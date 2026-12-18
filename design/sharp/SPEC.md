# Large-print look: build spec

The owner approved it on Dec 18 (thread answer to the designer's card). It replaces the Harbour-blue/Newsreader look everywhere: the app, the hub, the icon and the gallery.

The source of truth is `tokens.css` (exact values) plus this file. The boards in this folder, `*-today-vs-sharp.png`, show today on the left and the target on the right. They were made by injecting `app-sharp.css` (in this folder) and `hub/hub-sharp.css` into the real pages, so every change here is CSS plus the few markup changes listed.

**Fit:** body sizes and the text-size scale do not change. Only the typeface does. Run the full layout matrix: if a cell fails because Atkinson is wider, report the cell, and do not shrink text.

## Everywhere (app and hub)

1. **Type:** one family, Atkinson Hyperlegible Next. Self-host the latin woff2 at 400, 700 and 800 (SIL OFL), as the hub does now. Remove Inter and Newsreader.
   - Headings, titles and the wordmark: 800, tracking -0.01em, same sizes as today.
   - Body: 400. Bold body: 700.
2. **Colour:** ink #111 on white. Green, amber and red appear **only** for the three statuses. No blue anywhere (links, focus ring, Listening pill, primary button and logo tile are all ink).
3. **Radius 0 on everything:** buttons, inputs, cards, chips, tabs, the Listening pill and dialogs. Circles in icons stay round.
4. **Primary button:** #111 fill, white 700 text, radius 0, min-height 56px, padding 16px 28px, no arrow icon. **(F8)** On narrow phones, slice 45's padding rule wins over the 28px sides, so words never break mid-word at 320px.
5. **Secondary actions:** white, `--rule-control` (2px, 3px in high contrast) solid #111, radius 0, ink 700 text. This **replaces #151's borderless text buttons**: older users need the box to see it's a button. Keep #151's line icons inside the box if you like, but the box stays.
6. **Inputs:** white, 2px #111 (3px in high contrast), radius 0. Hints sit above the box, not as placeholders (#88, #94).
7. **Top bar:** white, with a 3px #111 rule under it. The wordmark is text only (no tile) at 800. Keep #151's single "Aa" button at every width, square with a 2px edge. The sheet's three controls are secondary buttons.
8. **Links:** ink, 2px underline, offset 3px.
9. **Focus ring:** 3px #111, offset 3px. On the black primary button the offset puts the ring on white, so it stays visible. **Exception (F7):** inside the STOP red panel the ring stays white, as on main (white on #9E1B14 is 8.0:1; #111 there is 2.36:1).
10. **Dividers between list rows:** 1px #CFCFCF (decorative). Every edge you can press is #111.

## Per screen (one worktree each)

**Listening (calm, Be careful, STOP, problem)**
- Listening pill: #111 fill, white text, radius 0. During a problem (#91 ruling): white, 2px #111 edge, black "!" icon.
- "I can hear the call." line: slate #3A3A3A, a 1px #CFCFCF rule under it.
- Advice and Notes are split by a 3px #111 vertical rule (horizontal when stacked).
- Calm card: white fill, 3px `--color-ok-strong` edge with a 12px left edge, and the green check and title as today. No green tint.
- Be careful card and STOP panel: as today, radius 0. "I hung up" stays white with red text, radius 0.
- "Say this" reminder: white, 2px #111 edge, radius 0. "I said it" is a secondary button.
- Notes: "Notes" title 800 at 1.15em.
  - Older notes: #4A4A4A, 400.
  - Newest note (`.note:last-child`): #111, 700, a 6px #111 left bar, and padding-left 12px. Older notes get padding-left 12px too (transparent bar) so lines align.
  - A Be careful highlighted note keeps its amber outline and fill.
- Notes / Everything said tabs: the selected tab is #111 fill with white text, the other is white with a 2px #111 edge. Radius 0.

**My calls**
- Start listening: primary.
- Each day gets an 800 heading with a 3px #111 rule under it. Calls are rows on white separated by 1px #CFCFCF rules. No cards, no row borders, no radius. This replaces #156's rounded grouped container.
- Status chips: radius 0, colours as today.

**Summary (call page)**
- Verdict card: white, a 3px edge in the status colour with a 12px left edge (same as the calm card), radius 0. Title 800 in ink. Only the icon is coloured.
- Tabs as in Notes. The tab reads "Everything said" on both Listening and Summary. Actions are secondary buttons. The emailed line is ink, tick included.

**Welcome**
- Numbered steps: the numeral sits in a 40px #F2F2F2 square with an 800 #111 numeral.
- "Good to know" panel: white with a 1px #CFCFCF top rule, no tint box.
- Form inputs per item 6.

**Sample call start, problem screen, "I can't find this call", allow microphone:** tokens and the rules above only.

## Hub (antiscamtools)

Exact CSS is in `hub/hub-sharp.css` (it overrides the live `styles.css`; fold it in). Markup changes:
- Remove the tile SVGs from the top bar and the tool heading.
- Remove the "Our tools" eyebrow.
- Remove the arrow from "Open My Call Helper".
- Replace the drawn `figure.preview` with `<figure class="shot"><img src="stop-crop.png" alt="" width="360" height="410"><figcaption>When a caller asks for a code, this fills the screen.</figcaption></figure>`. The asset is `hub/stop-crop.png`, a real capture of the phone STOP screen in the new look. Recapture it from the built app if anything in STOP changes.
- Favicon: `hub/hub-mark.svg` (the same mark, tile in #111).

Sizes: h1 is 80px at 100% desktop, line-height 1.0, tracking -0.025em, max 15ch. Below 820px it's 42px with `overflow-wrap: anywhere`. The lede is 26px in ink. Sections and the footer each get an 8px #111 top rule. The points and report rows have 1px #CFCFCF rules and no bullets or cards.

## Icon and Product Hunt

`icon/` holds the same mark with the tile in #111: icon.svg, 512, 180, 32, and thumbnail-240. Swap `app/icon.svg` and `app/apple-icon.png` (icon-180). A new mark waits until after launch. The designer recaptures the gallery once the app PRs merge.
