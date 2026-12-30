# Step 6 removal record

Baseline is merge 7d35c019, the signed V5 step 5 and privacy notice. The cleanup retains the same V5 rendering and the data, routing, recording, helper consent, and privacy logic.

| Removed | Reference check |
| --- | --- |
| app/v5-legacy.css | Sole importer app/layout.tsx removed; all public screens already use data-v5-screen. Former portals removed. |
| components/TopBar.tsx and TopBar.module.css | AppTopBar imports components/v5/TopBar only; NotHearingMark was the only live import, moved verbatim into components/NotHearingMark.tsx. |
| components/WrappingPill.tsx, ActionIcon.tsx, HugLabel.tsx, app/my-calls/icons.tsx | No imports from app, components, lib or tests. |
| app/welcome/Onboarding.tsx and welcome.module.css | Sole reference was fallback of WelcomeScreen, which is called only in edit mode by app/page.tsx. /welcome redirects are retained. |
| app/listening/listening-artboard.css | No application import; ListeningScreen imports v5-listening.css. |
| Legacy TextControls and MoreBelow branches | Old TopBar/Onboarding were the only callers of the former branches. V5 controls and cue implementation retained. No caller of CardBelow. |
| public/brand/grain.svg, mark.svg, onboarding-listening.png, onboarding-stop.png | No current app/code references. Keep brand/scene.svg because the existing legacy redirect test references its public address. |
| Former token references | Obsolete styles removed; invalid helper-email status declarations referencing missing tokens removed (these already inherited V5). |

## Test retirement / migration

- 581-v5-base: removed the parser test for the deleted legacy stylesheet. CSS literal and token guards plus build and current primitive browser tests remain.
- 96-spacing-guard: retired exact allowances and self-test for deleted old top bar and listening artboard. Kept off-scale detection and sabotage cases.
- 263-onboarding: retired old front-page positions, old pill and one-screen rules; V5 front and audit test cover the V5 layout. Kept first-visit data, direct listening with permission, no helper created, no sideways scroll / broken words, help route, helper row, search threshold and translation review gates.
- 263-remaining-screens: replaced Granola button, former sample prompt, old Text size sheet geometry with V5 front/step 5/design audit. Retained field reachability, modal fit, high contrast control, backdrop dismissal and focus return.
- 410-listening-font: retains rendered-font CDP detection; Atkinson Next now the only app font.
- 498-537-buttons: retains wrapped button and shared CSS-order regression with V5 geometry and high contrast.
- 88-i18n-preview-production: compare actual V5 headline while preserving preview-vs-production check.

## Initial before and after proof

20 tests pass on both baseline and cleanup, 70 matching screenshot paths (390×844 and 1366×768, with additional privacy size captures). 67 are pixel-identical. The three differences are enumerated in pixel-comparison.json:
- Laptop STOP: 3028 pixels, async email status "I emailed Sarah" versus "Emailing Sarah" and note timestamps one second apart. The card, button placement and text styling otherwise match.
- Phone STOP: 505 pixels, the live timestamp text changes while the test takes its screenshot.
- Laptop empty My calls: 26 pixels at the two button corner edges; every changed RGB channel differs by at most 1, consistent with rasterization, geometry unchanged.
- 24-listening-matrix: the old fixed-space, pill and colour/rival assertions are replaced by V5 measurements at every original viewport and contrast, grouped into a single real call progression per cell. Note counts, actual STOP reason, action presence and one Stop listening, fixed end slot, no horizontal scroll, whole words, focus and false-alarm reachability remain. The V5 call/rail/fixed-press and warning cue suites cover connection, side rail, action transitions and pane scroll behavior.
- 100-squint: the former design's relative salience ratios and sabotage of that image-analysis method are replaced by the signed V5 computed palette/type/control/contrast audit. Each state still appears in V5 screen proofs; the old squint test had no unique app behavior test.
- 52-status-contrast-proof: screenshot-only former palette captures are replaced by V5 state screenshots and computed contrast checks.
- 318-v4-layout: previous fixed warning space, headings, bar positioning and colours replaced by 24 matrix and V5 call/rail/audit. Progression, caller proof, courtesy line, note tags, one vibration, helper action, newest-note fade and calm safety rule remain in the updated test.
- 318-v4-motion: V5 uses no former opacity animation; warning-before-note 3-second queue, coalescing rapid notes, immediate STOP, and reduced-motion behavior are retained.
- 318-v4-after: V5 after-card and hidden Call ended status replace former fixed warning space/visible status; countdown, pause when hidden, focus and single announcement, Stay here, Open now, queued changes, double press, saving and navigation behavior remain.
- 263-token-sweep: replaced the former palette exception list by the V5 all-surface colour audit and colour literal/token checks.
- 501-wrapping-pill: failed-summary action is now a V5 text link. It still fits its label at all original cells, shows a keyboard focus ring and opens Everything said.
- 46-long-call-summary: the focus ring uses the signed V5 shadow; preserved summary length, failure states, word visibility, focus and tab action.
- 25-listening-wave-c-proof: cue dismissal changed by the designer; returning to the end still restores the notes-follow position. Reload, false alarm then STOP, no audio output and note visibility checks remain.
- 53-status-contrast: V5 section 6 sets 4.5:1 text contrast and the token edge/focus shadow. Kept measurements across each verdict, both contrast modes, form/search inputs and keyboard traversal; updated search threshold to six calls.
- 263-error-404-sample: former problem, 404 and practice-bar layout replaced by V5 front/step5/practice-short/audit. Reachability of error actions, navigation from the 404, truthful third sample tick, mic-permission start, sample result/action and absence of practice action on real calls remain.
- 282-mic-step: updated former sample-drawing, top-bar and one-screen geometry to the V5 microphone layout. Every original main viewport, normal and large text and all three languages keep exact displayed privacy words, no sideways scroll or broken words, cue dismissal and visible text/actions, and keyboard denial/focus/alert/retry. The V5 front test retains Not now returning to the originating page and the direct My calls fallback.
- 376-control-edges: V5 real secondary/field edges in both contrasts, the language select, saved title and delete controls, live call Stop, stepper limit reasons, contrast switch state and thumb movement, and injected save failure/keyboard field focus replace the old dashed/pill/round edge expectations. V5 base proves enabled/aria-busy button dimensions and suppression of activation.

The independent audit adds 46 comparable screenshots, including all primary pages and live warning states at the two requested sizes. 43 are pixel-identical. The remaining three differences are 17, 11 and 11 corner-edge pixels respectively, every RGB channel within one value. See audit-pixel-comparison.json. A duplicate of the full comparison's affected empty-call-list state was measured with both captures.

### Spec interpretation
- Section 11's fitted and capped headings and front example STOP are excluded from the four ordinary type-size cap; the audit records all actual sizes and counts ordinary text sizes separately.
- The privacy banner is a separate, explicitly nonmodal surface with its own main OK; at most one primary action on each surface.
- The top bar and More below are signed text/navigation controls, not rectangular action buttons. The switch and segmented navigation have their own design geometry.
- A hyphen is a legal line-break point (made-up and Anti-Fraud). The audit detects breaks within alphabetic words, including words containing apostrophes.
- The 50 removal paths in REMOVED-STRING-KEYS.txt apply to all three dictionaries and the two review maps; the previous approved French/Spanish privacy suffix is still asserted against its exact literal.

- 377-person-row: V5 person row matrix retains name, accessible link, saved/empty helper, email on/off, all languages and contrasts, wrapping and reachability. V5 My calls and saved call (581-v5-calls) covers the page-flow list, search and initial cue; 581-v5-more-below-controls covers cue edge presses; 581-v5-step5 covers unreadable old helper. Removed former circle, brown row, nested list and main-position pixel comparisons because the signed V5 design replaces those surfaces.

- 318-item9-proof: obsolete white card geometry and screenshots replaced by 581-v5-step5 "V5 Help, Text size, form and error screens fit", 263-error-404-sample "V5 problem and 404 actions are reachable", 581-v5-call "V5 connection states" and "V5 same-call recovery and reading help keep the warning visible", 95-mic-stopped "f at calm: the card", and 59-session-length "B1: a 44-minute call is untouched" (stopped card and restart).
- 417-card-room: signed V5 scrolling replaces the old fixed card room and per-cell movement caps; the original fact and note progression stays in the same matrix, with the fact, quote, newest note and Stop reachable.
- 98-motion: V5 stationary real-button press and existing reduced-motion/no-fade checks replace old scale and transition tokens.
- 322-free-tag: V5 exact free privacy line and scaled Small text in both contrasts replace the deleted lime badge.

- 450-pill-above-buttons, 444-calm-and-quiet, 539-careful-pill: signed V5 one-time cue and fixed 48px row replace recurring V4 cue, fade and Notes below geometry. Current 404 and call matrices check actual visible controls and text reachability; 581-v5-more-below-controls, 581-v5-fixed-press-priority and 581-v5-stop-clearance cover native hit targets.

## Checked, unchanged

- tests/263-listening-solid.spec.ts (22/22 passed; no behavior changes).
