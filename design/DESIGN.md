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
- **Drop order applied as §0 rules 5, 6 and 8 say:** the Why line shows only in landscape at normal text; 175% and 200% use the short wording; on phones at 175%+ the notes give way while STOP shows, and the calm-state "I'm listening…" line and "Hang up if…" reminder are hidden.
- **Contrast rule from §3:** #7A4B00 and #1E6B33 are outlines and fills only. All text on the amber fill is #1A1A1A (#000000 in high contrast).
- **Self-measuring.** Each mockup file measures itself on load and prints a banner at the top: the panels that overflow, any Advice panel whose content is clipped (it has `overflow: hidden`, so this is checked separately), and any top bar whose left side is clipped. The proof captures carry this banner.

## Findings — the packet's layout does not fit everywhere

The plan says to report rather than shrink text, drop required lines, or trim copy. These are measurements, as printed by each file's banner (content height / available height, in CSS px).

### 1. STOP on the phone at 175% and 200% loses a "never dropped" line

All three drop-order steps are applied (no Why line, short wording, no notes). STOP still does not fit:

| Panel | Panel height needed / available | What is lost |
|---|---|---|
| phone, STOP, 175% | 874 / 778 | "This is a false alarm" is cut off the bottom |
| phone, STOP, 200% | 969 / 778 | "This is a false alarm" and part of the number are cut off |

§0 rule 5 says "This is a false alarm" is never dropped. The packet needs a fourth drop step for phones (for example the "I can hear the call." line while STOP shows), or a smaller STOP word at the top steps. That is a product decision, not a builder one. STOP fits on the phone at 100%, and on every other surface at every step.

### 2. The Advice panel cannot hold the "always shown" card at large text

§4.4 makes the "Hang up if anyone asks for:" card and the tip always shown, and §0 says the Advice panel never scrolls. Together they do not fit:

| Surface | State, text | Advice content / available |
|---|---|---|
| iPad landscape | Be careful, 100% | 768 / 682 — the tip is cut off |
| iPad landscape | No warning signs, 200% | 1131 / 653 |
| iPad landscape | Be careful, 200% | 1658 / 653 |
| Laptop | Be careful, 100% | 649 / 630 |
| Laptop | No warning signs, 200% | 953 / 601 |
| Laptop | Be careful, 200% | 1421 / 601 |
| iPad portrait | Be careful, 200% | panel 1616 / 1178 |
| Phone | No warning signs, 100% | panel 851 / 778 |
| Phone | Be careful, 100% | panel 1142 / 778 |
| Phone | Be careful, 200% | panel 3753 / 778 |

The "Be careful" state on the **primary surface at default text** is already 86px short. The packet's §0 rule 8 (hide the reminder on phones at 175%+ while calm) is the only relief it gives, and it covers only one of these cases. A decision is needed: let the fixed card scroll or collapse while the status and the what-to-do stay pinned, or drop the card in the "Be careful" state.

### 3. The listening top bar does not fit at 360px

At 360px the top bar holds "Listening · 04:12", "Stop listening" and the "Aa" button, all at the fixed 18px bold. The left side needs 203px and has 90px, so the timer and most of "Listening" are clipped on every phone panel. Options for the packet: shorten the listening pill on phones (for example the time only), or move "Stop listening" out of the bar on phones.

### 4. The packet contradicts itself on which side Advice is on

§0 says "Two columns: Advice left, Notes right" and puts the status "at the top left in landscape". §4.4 calls Notes the "Left panel" and Advice the "Right panel". The mockups follow §0 (Advice left), because §0 states the eye flow it is meant to serve. The packet should be corrected to one answer.

## What fits

- STOP is fully visible at 100%, 175% and 200% on iPad landscape, iPad portrait and laptop, and at 100% on the phone.
- "No warning signs so far" fits at 100% on iPad landscape, iPad portrait and laptop.
- Every fold state is right: three buttons at 1180 and 1366, "Text size" at 820, "Aa" at 360. "Smallest text" is disabled at 100% and "Biggest text" at 200%.
- The icon reads at 180×180 and 32×32 on light and dark, and at top-bar size.
