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
| `onboarding/speakerphone-onboarding.html` | The three "How it works" steps with a drawing each, the "On a phone call?" start card, the amber "I can't hear the call" line and when it appears, and the three-press first-visit path. | #25 |
| `onboarding/phone-speaker.svg` | "Where the speaker button is" drawing (a generic phone). | #25 |
| `icon/icon.svg` | Sound-wave mark source, `currentColor`, 512 viewBox, scaled to 0.94 so it sits inside the maskable safe circle. | #24 |
| `icon/icon-180.png` | apple-touch-icon: opaque white, square, no pre-rounded corners. | #24 |
| `icon/icon-512.png` | Maskable: full-bleed white. Measured: the farthest dark pixel is 199.6px from the centre; the safe circle's radius is 204.8px. | #24 |
| `icon/icon-32.png` | Small-size legibility export. | #24 |
| `icon/icon-legibility.html` | The exported PNG files at 512 (with the safe circle drawn), 180 and 32 on light (#FFFFFF) and dark (#111111); the SVG source on dark; the mark at top-bar size. | #24 |
| `tools/build-mockups.mjs` | Generates the four surface files from one panel template, so the copy and markup cannot drift between surfaces. `node design/tools/build-mockups.mjs`. | #12 |
| `tools/export-icons.mjs` | Exports the three PNGs from `icon.svg` and prints the measured safe-circle check. `node design/tools/export-icons.mjs`. | #24 |

Note on the onboarding sheet: its heading ("Getting your call onto the speaker") and one-line intro are labels for this design sheet, not proposed screen copy. Every on-screen string in it — the three steps, the start card, the amber line, the button names — is verbatim from the packet.

## How the mockups work

- **A panel is the device.** Each panel is exactly the surface's pixel size with `overflow: hidden`, so anything that does not fit is visibly clipped.
- **Fold per panel, never a media query.** `data-fold="three" | "one" | "aa"` on each panel, because every panel lives in one document.
- **Text scales like the app:** `--text-scale` on the panel, body `calc(22px * var(--text-scale))`. The top bar stays 60px with 18px bold text at every step. High contrast is `data-contrast="on"` overriding the tokens. (Until review round 1 the token block was keyed to `"high"`, so no "on" panel actually rendered high contrast; it is fixed, and the banner now checks the computed palette.)
- **Contrast rule from §3:** #7A4B00 and #1E6B33 are outlines and fills only. All text on the amber fill is #1A1A1A (#000000 in high contrast).
- **Notes stick to the newest line** (§0 rule 4): the list is anchored to its bottom, so older lines are the ones cut at the top edge.
- **The PM's design decisions 1–6** (slice `DECISIONS.md`, 2026-12-15) are applied; decisions 5 and 6 are described under Findings. The planner is amending the packet to match:
  1. *Phone STOP drop steps.* On phones while STOP shows, the measuring script applies, in order and only until STOP fits: hide the hearing line → hide "Don't share any codes." → hide the email status → cap the STOP word at 150%. Each phone STOP panel's label records which steps it needed. The never-dropped lines are never touched.
  2. *Advice split.* A pinned status block (status card, what-to-do, and all of STOP) that never scrolls, plus a reference card ("Hang up if anyone asks for:" and the tip). The card shows only in the calm state, scrolls inside its own box when it does not fit, and is hidden on phones at 175%+ (the PM's refinement, matching old §0 rule 8). In stacked layouts it gives way before the notes do.
  3. *360px pill.* Under 500px the listening pill is the sound-wave and the time ("04:12"), with the accessible label "Listening, 4 minutes 12 seconds". "Stop listening" stays in the bar, except on STOP.
  4. *Advice left.* In landscape and on the laptop, Advice is the left column (§0 wins over §4.4).
- **STOP has one way out** (§4.6): "I hung up" replaces "Stop listening", so STOP panels have no "Stop listening" in the bar.
- **STOP now shows the email status line** from §4.6 ("I emailed Sarah at 11:36.") under the helper's number on every surface. The first round left it out; decision 1 drops it on phones only when needed.
- **Self-measuring.** Each mockup file measures itself on load and prints a banner listing every failure: panel overflow; pinned Advice content clipped (Advice is `overflow: hidden`, so this is measured directly); a reference card squeezed below 44px; the newest note line not fully visible inside the Notes box; a clipped left side of the top bar; the top bar or Advice panel clipped sideways (`scrollWidth`); and a computed palette that does not match the panel's contrast setting. The proof captures carry this banner.

## Findings

### Round 1 findings — status after the PM's decisions

| # | Round 1 finding | Status now |
|---|---|---|
| 1 | Phone STOP at 175%/200% lost "This is a false alarm" | **Resolved.** 175% needs two drop steps (hearing line, "Don't share any codes."); 200% needs three (plus the email status). The STOP-word cap is not needed. Every never-dropped line is visible. |
| 2 | The always-shown "Hang up if…" card overflowed Advice | **Resolved for "No warning signs" and STOP** on every surface: the card scrolls in its own box or is hidden. "Be careful" is resolved by decisions 5 and 6 below. |
| 3 | 360px top bar clipped | **Resolved at normal contrast and on STOP. Not resolved at high contrast in the calm and "Be careful" states**, see below. |
| 4 | Advice side contradiction | **Resolved** by the decision. The mockups already followed §0. |

### "Be careful" at large text — decision 5 applied

The pinned "Be careful" block was over on 8 panels after decisions 1–4. Decision 5 (PM, 14:11Z) gives it a drop order. The measuring script applies the steps in order at load, only until the block fits, and each panel's label records what it used: (1) the reason block → (2) "Something in this call is a warning sign." → (3) the short what-to-do, "Don't give out any information." → (4) on phones, the hearing line. The title and the what-to-do line are never dropped.

| Panel | Steps used | Result |
|---|---|---|
| iPad landscape, 200% (contrast off and on) | reason block | fits |
| Laptop, 200% (off and on) | reason block | fits |
| Phone, 100% (off and on) | reason block | fits |
| Phone, 200% (off and on) | all four, plus decision 6 | fits |

**Decision 6 (PM, 14:15Z) closed the last gap.** After decision 5 the phone at 200% was still 12px over (panel 790/778). On phones at 175% and above, while "Be careful" or STOP shows, the Notes tab switch is now hidden and the Notes view stays. With that, the phone "Be careful" 200% panels fit, and the highlighted newest note is fully visible.

Cosmetic residue for the #7 build, not a fit problem: at 44px bold on the phone, "information." is wider than the 294px text line, so its full stop sits on a line of its own. It fits as it is; the real screen may want to handle that wrap.

### Still over: the phone top bar at high contrast (review round 1)

Once high contrast really applied, the 3px borders on "Stop listening" and "Aa" left too little room for the "04:12" pill on the phone. The pill needs 89px and has 82, so the last digit runs into "Stop listening":

| Panel | Measurement |
|---|---|
| phone, "No warning signs so far", 100%, high contrast on | top-bar left 89 / 82 px |
| phone, "No warning signs so far", 200%, high contrast on | 89 / 82 |
| phone, "Be careful", 100%, high contrast on | 89 / 82 |
| phone, "Be careful", 200%, high contrast on | 89 / 82 |

STOP panels fit, because "Stop listening" is not in the bar there. No DECISIONS.md step covers the top bar, so nothing was changed to hide this. Options for the PM: tighten the bar buttons' side padding on phones from 12px to 8px (a token step; this frees 8px and keeps every target 44px or more), or let the pill drop the sound-wave on phones at high contrast.

### Recommendation for the listening build (#7)

The calm-state reference card now scrolls inside its own box. A scrollbar alone is easy to miss for this audience. The real screen should show that there is more (for example, fade the cut edge as the notes already do), and the card should stay keyboard-scrollable (the mockup gives it `tabindex="0"`). This is a note for the build, not a change made here.

## What fits

After review round 1, with high contrast really applied: **48 of 52 panels fit**. The four that fail are the phone top-bar cases above. iPad landscape, iPad portrait and laptop read "0 panels overflow".

- STOP: every surface, every step (100%, 175%, 200%), contrast on and off, with one way out.
- "No warning signs so far" and "Be careful": every surface and step, except the phone at high contrast (the top bar, above).
- Every fold state is right: three buttons at 1180 and 1366, "Text size" at 820, "Aa" at 360. "Smallest text" is disabled at 100% and "Biggest text" at 200%.
- The icon: the exported PNGs read at 180 and 32 on light and dark, the 512 mark is inside the maskable safe circle by measurement, and the same mark is used in the top bar.

Drop steps used (from the panel labels; the same with high contrast on and off): phone STOP 175% — hearing line, "Don't share any codes."; phone STOP 200% — those plus the email status; "Be careful" at 200% on iPad landscape and laptop, and at 100% on the phone — the reason block; phone "Be careful" 200% — all four decision 5 steps plus decision 6. Nothing else is dropped anywhere.
