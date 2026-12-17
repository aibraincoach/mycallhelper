# Slice 28: the brand palette in the app (#60, Issue 90)

The app wears the signed brand: values from `design/brand/tokens.css` and `design/brand/app-tokens.css` (the set the Product Hunt gallery was shot with).

**All captures change colour; the matrix proves none change layout.**

## Beside the designer's pictures

| Designer | Build |
|---|---|
| `design/launch-brand/src/my-calls.png` (gallery) ![](../../design/launch-brand/src/my-calls.png) | ![](after/my-calls-ipad-100.png) |
| `design/launch-brand/src/welcome-ipad.png` (gallery) ![](../../design/launch-brand/src/welcome-ipad.png) | ![](after/welcome-ipad-100.png) |
| `design/sample-start/PadLSampleBrand` (rendered offline, so its web font falls back) ![](boards/PadLSampleBrand.png) | ![](after/sample-call-ipad-100.png) |
| Sheet's "built screen" (`design/brand/proof/shot-Brand.png`) | [shot-Brand.png](../../design/brand/proof/shot-Brand.png) |

## Token moves

- **Every token in `tokens.css`, at normal and high contrast,** plus `--color-brand-accent: #FFFFFF` and `--color-control-border: #8A8275` from `app-tokens.css`. Checked by `tests/38-brand-tokens.spec.ts`.
- **`--color-border` is now a control outline** (3.6:1). Uses that were only dividers or panel edges move to `--color-panel-border`. In normal contrast it is the same `#E3DDD2` as `--color-border-soft`; in high contrast it is black, so high-contrast panels keep their black edge.
  - **Moved:**
    - `globals.css`: page footer, Welcome bar, Advice panel, "Hang up if..." card, tip, Notes panel, tab row
    - `call-summary`: the failed card, verdict card, delete dialog
    - `allow-microphone`: the two browser picture boxes
    - `TextControls`: the text-size popover
  - **Kept as control outlines:**
    - `call-summary`: name field, Change name, Keep (delete dialog)
    - `TextControls`: the trigger
    - `TopBar`: My calls

## For the designer

- **Ink-filled controls left as they are** (the rule says other buttons are white with an outline):
  - the "I said it" reminder button (your slice 26 call)
  - "Jump to newest" in Notes
  - Welcome's "Say this" badge
- **Green I was unsure about:** the tick and text of the "emailed" line on the summary (`helper-email-status`; on STOP it is already white). It is not a "No warning signs" thing, but it is a success state. Left green.
- **Selected rows:** I found no selected-row element to put on the brand tint. The Notes pills mark the active one with an outline. Numbered steps (Welcome) are on the tint.
- **Type (not in this slice), headings in Inter where the sheet says Newsreader:**
  - the top-bar wordmark "My Call Helper"
  - "My calls" and the day headings on My calls
  - "How it works", "Someone I can warn for you" and "Good to know" on Welcome
  - "Notes" on the listening screen
  - the summary section headings ("What the call was about", ...)

## Before and after

| Screen | Before (main) | After |
|---|---|---|
| Welcome, iPad landscape, 100% | ![](before/welcome-ipad-100.png) | ![](after/welcome-ipad-100.png) |
| Welcome, iPad landscape, 100% high contrast | ![](before/welcome-ipad-100-hc.png) | ![](after/welcome-ipad-100-hc.png) |
| Welcome, iPad landscape, 200% | ![](before/welcome-ipad-200.png) | ![](after/welcome-ipad-200.png) |
| Welcome, iPad landscape, 200% high contrast | ![](before/welcome-ipad-200-hc.png) | ![](after/welcome-ipad-200-hc.png) |
| Welcome, phone, 100% | ![](before/welcome-phone-100.png) | ![](after/welcome-phone-100.png) |
| Welcome, phone, 100% high contrast | ![](before/welcome-phone-100-hc.png) | ![](after/welcome-phone-100-hc.png) |
| Welcome, phone, 200% | ![](before/welcome-phone-200.png) | ![](after/welcome-phone-200.png) |
| Welcome, phone, 200% high contrast | ![](before/welcome-phone-200-hc.png) | ![](after/welcome-phone-200-hc.png) |
| My calls, iPad landscape, 100% | ![](before/my-calls-ipad-100.png) | ![](after/my-calls-ipad-100.png) |
| My calls, iPad landscape, 100% high contrast | ![](before/my-calls-ipad-100-hc.png) | ![](after/my-calls-ipad-100-hc.png) |
| My calls, iPad landscape, 200% | ![](before/my-calls-ipad-200.png) | ![](after/my-calls-ipad-200.png) |
| My calls, iPad landscape, 200% high contrast | ![](before/my-calls-ipad-200-hc.png) | ![](after/my-calls-ipad-200-hc.png) |
| My calls, phone, 100% | ![](before/my-calls-phone-100.png) | ![](after/my-calls-phone-100.png) |
| My calls, phone, 100% high contrast | ![](before/my-calls-phone-100-hc.png) | ![](after/my-calls-phone-100-hc.png) |
| My calls, phone, 200% | ![](before/my-calls-phone-200.png) | ![](after/my-calls-phone-200.png) |
| My calls, phone, 200% high contrast | ![](before/my-calls-phone-200-hc.png) | ![](after/my-calls-phone-200-hc.png) |
| Listening, calm, iPad landscape, 100% | ![](before/listening-calm-ipad-100.png) | ![](after/listening-calm-ipad-100.png) |
| Listening, calm, iPad landscape, 100% high contrast | ![](before/listening-calm-ipad-100-hc.png) | ![](after/listening-calm-ipad-100-hc.png) |
| Listening, calm, iPad landscape, 200% | ![](before/listening-calm-ipad-200.png) | ![](after/listening-calm-ipad-200.png) |
| Listening, calm, iPad landscape, 200% high contrast | ![](before/listening-calm-ipad-200-hc.png) | ![](after/listening-calm-ipad-200-hc.png) |
| Listening, calm, phone, 100% | ![](before/listening-calm-phone-100.png) | ![](after/listening-calm-phone-100.png) |
| Listening, calm, phone, 100% high contrast | ![](before/listening-calm-phone-100-hc.png) | ![](after/listening-calm-phone-100-hc.png) |
| Listening, calm, phone, 200% | ![](before/listening-calm-phone-200.png) | ![](after/listening-calm-phone-200.png) |
| Listening, calm, phone, 200% high contrast | ![](before/listening-calm-phone-200-hc.png) | ![](after/listening-calm-phone-200-hc.png) |
| Be careful, iPad landscape, 100% | ![](before/careful-ipad-100.png) | ![](after/careful-ipad-100.png) |
| Be careful, iPad landscape, 100% high contrast | ![](before/careful-ipad-100-hc.png) | ![](after/careful-ipad-100-hc.png) |
| Be careful, iPad landscape, 200% | ![](before/careful-ipad-200.png) | ![](after/careful-ipad-200.png) |
| Be careful, iPad landscape, 200% high contrast | ![](before/careful-ipad-200-hc.png) | ![](after/careful-ipad-200-hc.png) |
| Be careful, phone, 100% | ![](before/careful-phone-100.png) | ![](after/careful-phone-100.png) |
| Be careful, phone, 100% high contrast | ![](before/careful-phone-100-hc.png) | ![](after/careful-phone-100-hc.png) |
| Be careful, phone, 200% | ![](before/careful-phone-200.png) | ![](after/careful-phone-200.png) |
| Be careful, phone, 200% high contrast | ![](before/careful-phone-200-hc.png) | ![](after/careful-phone-200-hc.png) |
| STOP, iPad landscape, 100% | ![](before/stop-ipad-100.png) | ![](after/stop-ipad-100.png) |
| STOP, iPad landscape, 100% high contrast | ![](before/stop-ipad-100-hc.png) | ![](after/stop-ipad-100-hc.png) |
| STOP, iPad landscape, 200% | ![](before/stop-ipad-200.png) | ![](after/stop-ipad-200.png) |
| STOP, iPad landscape, 200% high contrast | ![](before/stop-ipad-200-hc.png) | ![](after/stop-ipad-200-hc.png) |
| STOP, phone, 100% | ![](before/stop-phone-100.png) | ![](after/stop-phone-100.png) |
| STOP, phone, 100% high contrast | ![](before/stop-phone-100-hc.png) | ![](after/stop-phone-100-hc.png) |
| STOP, phone, 200% | ![](before/stop-phone-200.png) | ![](after/stop-phone-200.png) |
| STOP, phone, 200% high contrast | ![](before/stop-phone-200-hc.png) | ![](after/stop-phone-200-hc.png) |
| Summary, iPad landscape, 100% | ![](before/summary-ipad-100.png) | ![](after/summary-ipad-100.png) |
| Summary, iPad landscape, 100% high contrast | ![](before/summary-ipad-100-hc.png) | ![](after/summary-ipad-100-hc.png) |
| Summary, iPad landscape, 200% | ![](before/summary-ipad-200.png) | ![](after/summary-ipad-200.png) |
| Summary, iPad landscape, 200% high contrast | ![](before/summary-ipad-200-hc.png) | ![](after/summary-ipad-200-hc.png) |
| Summary, phone, 100% | ![](before/summary-phone-100.png) | ![](after/summary-phone-100.png) |
| Summary, phone, 100% high contrast | ![](before/summary-phone-100-hc.png) | ![](after/summary-phone-100-hc.png) |
| Summary, phone, 200% | ![](before/summary-phone-200.png) | ![](after/summary-phone-200.png) |
| Summary, phone, 200% high contrast | ![](before/summary-phone-200-hc.png) | ![](after/summary-phone-200-hc.png) |
| Sample call, iPad landscape, 100% | ![](before/sample-call-ipad-100.png) | ![](after/sample-call-ipad-100.png) |
| Sample call, iPad landscape, 100% high contrast | ![](before/sample-call-ipad-100-hc.png) | ![](after/sample-call-ipad-100-hc.png) |
| Sample call, iPad landscape, 200% | ![](before/sample-call-ipad-200.png) | ![](after/sample-call-ipad-200.png) |
| Sample call, iPad landscape, 200% high contrast | ![](before/sample-call-ipad-200-hc.png) | ![](after/sample-call-ipad-200-hc.png) |
| Sample call, phone, 100% | ![](before/sample-call-phone-100.png) | ![](after/sample-call-phone-100.png) |
| Sample call, phone, 100% high contrast | ![](before/sample-call-phone-100-hc.png) | ![](after/sample-call-phone-100-hc.png) |
| Sample call, phone, 200% | ![](before/sample-call-phone-200.png) | ![](after/sample-call-phone-200.png) |
| Sample call, phone, 200% high contrast | ![](before/sample-call-phone-200-hc.png) | ![](after/sample-call-phone-200-hc.png) |
