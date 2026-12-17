# Design — slice 02 (OPR.99.0.1.2)

Design deliverables for My Call Helper: the listening screen on the four surfaces, the speakerphone onboarding, and the app icon. Covers #12, #25 and #24. Source of truth is `docs/build-packet.md` (§0, §1, §3, §4.1, §4.2, §4.4–§4.6, §7). No app code.

Open any HTML file directly in a browser. Nothing needs to be built or served.

## Deliverables

| File | Surface / state | Issue |
|---|---|---|
| `mockups/ipad-landscape-1180x820.html` | iPad landscape 1180×820 (primary). 13 panels: "No warning signs so far", "Be careful", STOP × 100%/200% × high contrast off/on, plus STOP at 175%. Fold: three buttons. | #12 |
| `mockups/ipad-portrait-820x1180.html` | iPad portrait 820×1180. Same 13 panels. Fold: one "Text size" button. | #12 |
| `mockups/laptop-1366x768.html` | Laptop / PC 1366×768. Same 13 panels. Fold: three buttons. | #12 |
| `mockups/phone-360x780.html` | Second phone 360×780. Same 13 panels. Fold: "Aa" icon, accessible label "Text size and contrast". | #12 |
| `mockups/_tokens.css` | The §0/§3 tokens, once: spacing 4/8/12/16/24/32, body 22px, steps 100–200%, normal and high-contrast palettes. | #12 |
| `mockups/_mockup.css` | Panel grid, the three zones, per-panel fold, the overflow banner. | #12 |
| `onboarding/speakerphone-onboarding.html` | The three "How it works" steps with a drawing each, the "On a phone call?" start card, the amber "I can't hear the call" line and when it appears, and the four-press first-visit path. | #25 |
| `onboarding/phone-speaker.svg` | "Where the speaker button is": a generic phone during a call, with Speaker as an on-screen call control (a speaker-with-sound-waves icon labelled "Speaker", framed by a dashed ring) among mute, keypad and end call. It is not a bezel button: pointing an older user at the bottom of the phone could send them to the home button and end the call. | #25 |
| `icon/icon.svg` | Sound-wave mark source, `currentColor`, 512 viewBox, scaled to 0.94 so it sits inside the maskable safe circle. | #24 |
| `icon/icon-180.png` | apple-touch-icon: opaque white, square, no pre-rounded corners. | #24 |
| `icon/icon-512.png` | Maskable: full-bleed white. Measured: the farthest dark pixel is 199.6px from the centre; the safe circle's radius is 204.8px. | #24 |
| `icon/icon-32.png` | Small-size legibility export. | #24 |
| `icon/icon-legibility.html` | The exported PNG files at 512 (with the safe circle drawn), 180 and 32 on light (#FFFFFF) and dark (#111111); the SVG source on dark; the mark at top-bar size. | #24 |
| `tools/build-mockups.mjs` | Generates the four surface files from one panel template, so the copy and markup cannot drift between surfaces. `node design/tools/build-mockups.mjs`. | #12 |
| `tools/export-icons.mjs` | Exports the three PNGs from `icon.svg` and prints the measured safe-circle check. `node design/tools/export-icons.mjs`. | #24 |
| `launch/` | Product Hunt launch kit: paste-ready copy and the demo clip script. The gallery and thumbnail are in `launch-brand/`. See `launch/README.md`. | #13 |
| `i18n/` | French and Spanish for every fixed string, with measured FR/ES mockups in `mockups/fr/` and `mockups/es/`. See `i18n/README.md`. | #14 |

Note on the onboarding sheet: its heading ("Getting your call onto the speaker") and one-line intro are labels for this design sheet, not proposed screen copy. Every on-screen string in it — the three steps, the start card, the amber line, the button names — is verbatim from the packet.

## How the mockups work

- **A panel is the device.** Each panel is exactly the surface's pixel size with `overflow: hidden`, so anything that does not fit is visibly clipped.
- **Fold per panel, never a media query.** `data-fold="three" | "one" | "aa"` on each panel, because every panel lives in one document.
- **Text scales like the app:** `--text-scale` on the panel, body `calc(22px * var(--text-scale))`. The top bar stays 60px with 18px bold text at every step. High contrast is `data-contrast="on"` overriding the tokens. (Until review round 1 the token block was keyed to `"high"`, so no "on" panel actually rendered high contrast; it is fixed, and the banner now checks the computed palette.)
- **Contrast rule from §3:** #7A4B00 and #1E6B33 are outlines and fills only. All text on the amber fill is #1A1A1A (#000000 in high contrast).
- **Notes stick to the newest line** (§0 rule 4): the list is anchored to its bottom, so older lines are the ones cut at the top edge.
- **The PM's design decisions 1–8** (slice `DECISIONS.md`, 2026-12-15) are applied; decisions 5–8 are described under Findings. The planner is amending the packet to match:
  1. *Phone STOP drop steps.* On phones while STOP shows, the measuring script applies, in order and only until STOP fits: hide the hearing line → hide "Don't share any codes." → hide the email status → cap the STOP word at 150%. Each phone STOP panel's label records which steps it needed. The never-dropped lines are never touched.
  2. *Advice split.* A pinned status block (status card, what-to-do, and all of STOP) that never scrolls, plus a reference card ("Hang up if anyone asks for:" and the tip). The card shows only in the calm state, scrolls inside its own box when it does not fit, and is hidden on phones at 175%+ (the PM's refinement, matching old §0 rule 8). In stacked layouts it gives way before the notes do.
  3. *360px pill.* Under 500px the listening pill is the sound-wave and the time ("04:12"), with the accessible label "Listening, 4 minutes 12 seconds". "Stop listening" stays in the bar, except on STOP.
  4. *Advice left.* In landscape and on the laptop, Advice is the left column (§0 wins over §4.4).
- **STOP has one way out** (§4.6): "I hung up" replaces "Stop listening", so STOP panels have no "Stop listening" in the bar.
- **STOP now shows the email status line** from §4.6 ("I emailed Sarah at 11:36.") under the helper's number on every surface. The first round left it out; decision 1 drops it on phones only when needed.
- **Self-measuring.** Each mockup file measures itself on load and prints a banner listing every failure: panel overflow; pinned Advice content clipped (Advice is `overflow: hidden`, so this is measured directly); a reference card squeezed below 44px; the newest note line not fully visible inside the Notes box; any word broken mid-word (the reviewer's per-character line-break scan, used unchanged); a clipped left side of the top bar; the top bar or Advice panel clipped sideways (`scrollWidth`); and a computed palette that does not match the panel's contrast setting. The proof captures carry this banner.

## Findings

### Round 1 findings — status after the PM's decisions

| # | Round 1 finding | Status now |
|---|---|---|
| 1 | Phone STOP at 175%/200% lost "This is a false alarm" | **Resolved.** Since decision 8, 175% needs one drop step (the hearing line) and 200% needs three (hearing line, "Don't share any codes.", email status). The STOP-word cap is not needed. Every never-dropped line is visible. |
| 2 | The always-shown "Hang up if…" card overflowed Advice | **Resolved for "No warning signs" and STOP** on every surface: the card scrolls in its own box or is hidden. "Be careful" is resolved by decisions 5 and 6 below. |
| 3 | 360px top bar clipped | **Resolved** by decision 3, plus decision 7 for high contrast (below). |
| 4 | Advice side contradiction | **Resolved** by the decision. The mockups already followed §0. |

### "Be careful" at large text — decision 5 applied

The pinned "Be careful" block was over on 8 panels after decisions 1–4. Decision 5 (PM, 14:11Z) gives it a drop order. The measuring script applies the steps in order at load, only until the block fits, and each panel's label records what it used: (1) the reason block → (2) "Something in this call is a warning sign." → (3) the short what-to-do, "Don't give out any information." → (4) on phones, the hearing line. The title and the what-to-do line are never dropped.

| Panel | Steps used | Result |
|---|---|---|
| iPad landscape, 200% (contrast off and on) | reason block | fits |
| Laptop, 200% (off and on) | reason block | fits |
| Phone, 100%, contrast off | none (since decision 8) | fits |
| Phone, 100%, contrast on | reason block | fits |
| Phone, 200% (off and on) | steps 1–3 (reason block, "Something in this call…", short what-to-do), plus decision 6; since decision 8 the hearing line stays | fits |

**Decision 6 (PM, 14:15Z) closed the last gap.** After decision 5 the phone at 200% was still 12px over (panel 790/778). On phones at 175% and above, while "Be careful" or STOP shows, the Notes tab switch is now hidden and the Notes view stays. With that, the phone "Be careful" 200% panels fit, and the highlighted newest note is fully visible.

### No word breaks mid-word — decision 8 applied (review round 2)

The earlier text here said only the full stop of "information." wrapped. That was wrong at high contrast: there the 3px borders narrowed the phone line, and the word itself split, "informatio" / "n.", in the never-dropped what-to-do line of phone "Be careful" 200%. The cause was `overflow-wrap: anywhere` on the panels, which lets a word split rather than overflow.

Decision 8 (PM, 14:32Z): on phones the Advice box's inner padding is 12px instead of 16px (a spacing-scale step), and words never break mid-word. The panels now use `overflow-wrap: normal`, `word-break: normal` and `hyphens: none`, so a word that cannot fit would show up as sideways clipping in the banner rather than splitting.

- "information." is one unbroken word, full stop included, at phone 200% with contrast on and off (measured: every character of the word on one line box).
- The banner runs the reviewer's per-character mid-word scan on every panel: 0 breaks across all 52.
- Negative control: restoring `overflow-wrap: anywhere` and 16px padding on phone "Be careful" 200% high contrast makes the banner fail with `word broken mid-word: "informatio|n."`, exactly the reviewer's finding.

### The phone top bar at high contrast — decision 7 applied

Once high contrast really applied (review round 1), the 3px borders on "Stop listening" and "Aa" left the "04:12" pill 7px short (89/82 px) on four phone panels: calm and "Be careful", 100% and 200%, high contrast on. Decision 7 (PM, 14:27Z): under 500px, the top-bar buttons' side padding is 8px instead of 12px, a step on the spacing scale. The sound-wave stays.

Result: all four fit. Measured across the phone file, the smallest bar button is 44.1 × 44px, and the tightest pill fits with **0px to spare**.

Residue for the #7 build: with zero slack, a longer timer will clip again. "04:12" fits; a call past an hour ("1:04:12") would not. The real pill needs a rule for long calls.

### Recommendation for the listening build (#7)

The calm-state reference card now scrolls inside its own box. A scrollbar alone is easy to miss for this audience. The real screen should show that there is more (for example, fade the cut edge as the notes already do), and the card should stay keyboard-scrollable (the mockup gives it `tabindex="0"`). This is a note for the build, not a change made here.

## What fits

Under decisions 1–8, with high contrast really applied: **52 of 52 panels fit**. Every banner reads "0 panels overflow", including the palette, sideways-clipping, newest-note and mid-word-break checks.

- STOP: every surface, every step (100%, 175%, 200%), contrast on and off, with one way out.
- "No warning signs so far": every surface, every step.
- "Be careful": every surface, every step.
- Every fold state is right: three buttons at 1180 and 1366, "Text size" at 820, "Aa" at 360. "Smallest text" is disabled at 100% and "Biggest text" at 200%. Every bar control is at least 44×44px.
- The icon: the exported PNGs read at 180 and 32 on light and dark; by measurement the 512 mark is inside the maskable safe circle (199.6 vs 204.8px); the same mark is used in the top bar.

Drop steps used (from the panel labels): phone STOP 175% — the hearing line; phone STOP 200% — the hearing line, "Don't share any codes." and the email status; "Be careful" 200% on iPad landscape and laptop (both contrasts) and phone 100% high contrast — the reason block; phone "Be careful" 100% normal contrast — none; phone "Be careful" 200% (both contrasts) — decision 5 steps 1–3, plus decision 6. Nothing else is dropped anywhere.
