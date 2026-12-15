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
| `icon/icon.svg` | Sound-wave mark source, `currentColor`, 512 viewBox, inside the 80% safe area. | #24 |
| `icon/icon-180.png` | apple-touch-icon: opaque white, square, no pre-rounded corners. | #24 |
| `icon/icon-512.png` | Maskable: full-bleed white, mark inside the 80% safe circle. | #24 |
| `icon/icon-32.png` | Small-size legibility export. | #24 |
| `icon/icon-legibility.html` | 512, 180 and 32 on light (#FFFFFF) and dark (#111111), and the mark at top-bar size. | #24 |
| `tools/build-mockups.mjs` | Generates the four surface files from one panel template, so the copy and markup cannot drift between surfaces. `node design/tools/build-mockups.mjs`. | #12 |

Note on the onboarding sheet: its heading ("Getting your call onto the speaker") and one-line intro are labels for this design sheet, not proposed screen copy. Every on-screen string in it — the three steps, the start card, the amber line, the button names — is verbatim from the packet.

## How the mockups work

- **A panel is the device.** Each panel is exactly the surface's pixel size with `overflow: hidden`, so anything that does not fit is visibly clipped.
- **Fold per panel, never a media query.** `data-fold="three" | "one" | "aa"` on each panel, because every panel lives in one document.
- **Text scales like the app:** `--text-scale` on the panel, body `calc(22px * var(--text-scale))`. The top bar stays 60px with 18px bold text at every step. High contrast is `data-contrast="on"` overriding the tokens.
- **Contrast rule from §3:** #7A4B00 and #1E6B33 are outlines and fills only. All text on the amber fill is #1A1A1A (#000000 in high contrast).
- **Notes stick to the newest line** (§0 rule 4): the list is anchored to its bottom, so older lines are the ones cut at the top edge.
- **The PM's four design decisions** (slice `DECISIONS.md`, 2026-12-15) are applied. The planner is amending the packet to match:
  1. *Phone STOP drop steps.* On phones while STOP shows, the measuring script applies, in order and only until STOP fits: hide the hearing line → hide "Don't share any codes." → hide the email status → cap the STOP word at 150%. Each phone STOP panel's label records which steps it needed. The never-dropped lines are never touched.
  2. *Advice split.* A pinned status block (status card, what-to-do, and all of STOP) that never scrolls, plus a reference card ("Hang up if anyone asks for:" and the tip). The card shows only in the calm state, scrolls inside its own box when it does not fit, and is hidden on phones at 175%+ (the PM's refinement, matching old §0 rule 8). In stacked layouts it gives way before the notes do.
  3. *360px pill.* Under 500px the listening pill is the sound-wave and the time ("04:12"), with the accessible label "Listening, 4 minutes 12 seconds". "Stop listening" stays in the bar.
  4. *Advice left.* In landscape and on the laptop, Advice is the left column (§0 wins over §4.4).
- **STOP now shows the email status line** from §4.6 ("I emailed Sarah at 11:36.") under the helper's number on every surface. The first round left it out; decision 1 drops it on phones only when needed.
- **Self-measuring.** Each mockup file measures itself on load and prints a banner listing every failure: panel overflow; pinned Advice content clipped (Advice is `overflow: hidden`, so this is measured directly); a reference card squeezed below 44px; the newest note line not fully visible inside the Notes box; and a clipped top bar. The proof captures carry this banner.

## Findings

### Round 1 findings — status after the PM's decisions

| # | Round 1 finding | Status now |
|---|---|---|
| 1 | Phone STOP at 175%/200% lost "This is a false alarm" | **Resolved.** 175% needs two drop steps (hearing line, "Don't share any codes."); 200% needs three (plus the email status). The STOP-word cap is not needed. Every never-dropped line is visible. |
| 2 | The always-shown "Hang up if…" card overflowed Advice | **Resolved for "No warning signs" and STOP** on every surface: the card scrolls in its own box or is hidden. **Not resolved for "Be careful" at 200%**, see the new finding below. |
| 3 | 360px top bar clipped | **Resolved.** The "04:12" pill fits beside "Stop listening" and "Aa" on all 13 phone panels. |
| 4 | Advice side contradiction | **Resolved** by the decision. The mockups already followed §0. |

### Still over: "Be careful" at large text

The "Be careful" status block is pinned and cannot shrink: the status card, the caller's quote, the reason, and the what-to-do line. At 200% it is taller than the Advice column. On the phone it is also 8px too tall at 100%, with the notes held to their one-line floor. Measured by the banners (content / available, CSS px):

| Surface | Text | Measurement | What is cut |
|---|---|---|---|
| iPad landscape | 200% | Advice 770 / 653 | the end of the what-to-do line |
| Laptop | 200% | Advice 711 / 601 | the end of the what-to-do line |
| Phone | 100% | panel 786 / 778 | 8px at the bottom |
| Phone | 200% | panel 2156 / 778 | most of the block, and the newest note line |

Same at high contrast on and off. iPad portrait fits at every step. None of the four decisions covers this state. Options for the PM: a drop order for "Be careful" (for example the quote before the reason, or the "Something in this call is a warning sign." line at 175%+), short forms for its lines at 175%/200% as STOP has, or letting the reason block scroll while the title and what-to-do stay pinned.

### Recommendation for the listening build (#7)

The calm-state reference card now scrolls inside its own box. A scrollbar alone is easy to miss for this audience. The real screen should show that there is more (for example, fade the cut edge as the notes already do), and the card should stay keyboard-scrollable (the mockup gives it `tabindex="0"`). This is a note for the build, not a change made here.

## What fits

Under the four decisions, 44 of 52 panels fit with nothing clipped:

- STOP: every surface, every step (100%, 175%, 200%), contrast on and off.
- "No warning signs so far": every surface, every step.
- "Be careful": every surface at 100% except the phone (8px over); iPad portrait at 200%.
- Every fold state is right: three buttons at 1180 and 1366, "Text size" at 820, "Aa" at 360. "Smallest text" is disabled at 100% and "Biggest text" at 200%.
- The icon reads at 180×180 and 32×32 on light and dark, and at top-bar size.

Banner totals: iPad landscape 2 of 13 fail, iPad portrait 0 of 13, laptop 2 of 13, phone 4 of 13. Every failure is a "Be careful" panel.
