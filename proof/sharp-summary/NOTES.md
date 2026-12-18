# Large-print Summary: SPEC items mapped to code

Spec of record: `design/sharp/SPEC.md` ("Everywhere" and "Per screen: Summary"), `design/sharp/tokens.css`.
Branch `feat/sharp-summary`, on the large-print base (PR 174, `origin/feat/sharp-base`) plus `feat/52-l3-summary` (design-review L3).

Captures: `before/` is origin/main (9adc341), `after/` is this branch. Each is 390x844, 320x568 and 1180x820, at 100% and 200%, normal and high contrast (`-hc`): `summary-calm-*`, `summary-careful-*`, `summary-stop-*` (full page), `delete-dialog-*` and `writing-*` (viewport). Made by `tests/90-sharp-summary-proof.spec.ts` (tests/58's calls, a fixed clock, the summary route held open, no paid calls).

| SPEC item | Where | What |
|---|---|---|
| Summary: verdict card white, 3px status-colour edge, 12px left edge, radius 0 | `app/call/call-summary.module.css` `.verdictCard` and its `[data-verdict]` rules | `border: var(--rule-bar)` + `border-left-width: 12px`; edge `--color-ok-strong` (calm, as Listening's calm card), `--color-careful-border`, `--color-stop-mark`. The tinted fills are gone. High contrast keeps the black edge (tokens: "as today"), same 3px/12px shape. |
| Summary: verdict title 800 in ink; only the icon is coloured | `.verdictHeading, .verdictBody, .hungUp` | All ink (`--color-text`). The STOP card's dark-red words (`--color-stop-deep`) are removed; the STOP icon keeps its red. |
| Summary: tabs as in Notes | `.tabs`, `.tab`, `.tabActive` | No grey tray. Selected: `--color-brand` fill, `--color-on-brand` text. Other: white with `--rule-control` ink edge (2px, 3px high contrast). Square, 700, at least 44px. |
| Summary: the tab reads "Everything said" (PM ruling F11) | `lib/summary/display.ts` `EVERYTHING_SAID_TAB` | Value changed; tests 46 (two), 23-summary-proof, 60-interruptions updated. Listening's NotesPanel label is another lane's. |
| Summary: actions are secondary buttons | globals `.text-button` (from the base) on Change name, Read aloud, Email, Delete, Keep it | Unchanged here. The module's `.emailHelper:disabled { opacity: 0.7 }` (from before the base) is removed: opacity took the "Sending…" text under 7:1, and globals' disabled style (muted ink, dashed edge) now applies. |
| Summary: the emailed line is ink, tick included | `components/HelperEmailStatus.tsx` (new optional `className`), `.toolbar .emailedInk`, `CallScreen.tsx` | Summary passes the ink class (700). Listening's STOP email line is unchanged (another lane). |
| Everywhere 1: headings and titles 800, -0.01em | `.title`, `.section h2` | `var(--heading-weight)`, `var(--heading-tracking)`. Sizes unchanged. |
| Everywhere 6: inputs white, 2px ink, 3px high contrast, radius 0 | `.titleInput` (Change name editor) | `var(--rule-control) solid var(--color-control-border)` (was 1px). |
| Everywhere 3: radius 0; dialogs | `.deleteDialog` | Edge `--rule-control` (2px, 3px high contrast), radius 0 (token). |
| L3 hand-off: "Keep it" the sharp secondary | `CallScreen.tsx` `text-button ${styles.deleteKeep}`, `.deleteKeep` | Already `.text-button` (white, `--rule-control` ink edge, square, ink 700). Min-height raised 44 to 52px to match "Delete" beside it. Text size untouched. |
| Everywhere 9 and F7: focus ring | `.summary ... :focus-visible`, globals | 3px ink, offset 3px. Nothing on the Summary is red-filled any more (STOP card is white), so no white-ring exception is needed here; Listening's STOP panel keeps its white ring (not touched). |
| Everywhere 10: decorative dividers 1px #CFCFCF | `.footer` border-top | `var(--rule-row) solid var(--color-rule)` (black in high contrast). |
| L3 hand-off: busy mark for "Writing your summary…" | none | SPEC has no busy mark, so none is added (ruling defaulted). The existing static "…" stays; it does not move, so reduced motion is already met. |

Merge resolution (`app/call/CallScreen.tsx`): kept the base's `text-button` classes and icons (PR 151 markup) and L3's refs (`changeNameRef`, `emailButtonRef`) on Change name and Email.

Scope (PM 05:08Z): the delete dialog's behaviour (review F6: showModal, focus to Keep it, Escape and focus return, router.replace, busy Delete) is its own safety lane, slice 58, off main, reusing L3's 88866a7 code and names. This branch keeps L3's F6 code as merged, unchanged, and only styles the dialog (edge, Keep it secondary, heights). When slice 58 merges, this branch rebases onto it and the F6 hunks collapse to 58's version.

Scope (PM 05:09Z): the rename behaviour (review F4: editing, Save changes, Escape, errors, focus return) is its own lane, slice 59, off main, with new rulings (a Cancel button, blur does nothing, a new error line, busy Save, the new title announced). This branch keeps L3's F4 code as merged, unchanged, and only styles the edit row: the name input gets the large-print edge (`--rule-control` ink), Save stays the primary button. The row (`.titleRow`) is `flex-wrap: wrap` with a 14px gap, so 59's Cancel (a `.text-button` secondary) sits beside Save, or wraps under it on a narrow phone or at 200%, with no CSS change; the error line keeps `flex-basis: 100%` and goes under both. When slice 59 merges, this branch rebases onto it and takes 59's behaviour.

"Keep it" is 52px tall on purpose (PM 05:4xZ): it matches "Delete" beside it and is above the 44px minimum. PR 181 (off main, lands via the base) will win on the dialog's onClose, the disabled Delete and the button order when this branch rebases onto it.

Open finding for slice 58: at 320x568 and 200% the delete dialog is taller than the screen and scrolls inside itself; the bottom edge of "Keep it" sits at the dialog's clipped edge in `after/delete-dialog-320x568-200*.png`. "Delete" stays at 0.82x text (as before), so it reads smaller than "Keep it".

Designer change on PR 184 (title at 320x568, 200% broke "compan / y"): below 400px wide `.title` is `min(var(--font-title-summary), 40px)` (main's 84px at 200% becomes 40px) with `hyphens: none`. Ruling defaulted: `overflow-wrap` stays `break-word` instead of `normal`. For any word that fits on the line the two are the same (nothing breaks); `normal` would push a word wider than the screen (tests/58's 30-letter title, issue 125) off the right edge. tests/90 asserts each word of "the phone company" and "Canada Revenue Agency" sits on one line at 320x568 200%, both contrasts; captures in `title-320/`. The `after/*-320x568-200*` captures predate this change (refreshed in the captures-only commit).

Rebased onto PR 174 head 308c3f0 (main's title sizes): the phone cap now reads `--font-title-summary`.

Test findings on 40df334 (168 passed, 2 failed):
- tests/58 at 320px, 200%, high contrast: "Change name" was 2px past the right edge (its 3px edge in high contrast; normal contrast fit). `.changeName` now has `max-width: 100%`, so the label wraps inside the box like Read aloud and Email.
- tests/54 "STOP with a helper phone": not a Summary change. Since issue 173 queued runs carry no model keys, so the real summary route answers 503 after "I hung up", the browser logs it and the fixture fails the test. That also explains the earlier unexplained failure in L3. The test now stubs the summary route (it is about the email).

Planner polish (PR 184):
- To-do rows: the row and label align to the start, and the 28px checkbox gets `margin-top: max(0px, (1lh - 28px) / 2)`, so it centres on the first line of a long item (0px at 100%, 14px at 200%) instead of the middle of the block.
- STOP verdict: the icon moved inside the heading, inline before "Scam warning." (1.2em, aligned to the first line), instead of its own centred column. It is `aria-hidden`, so the heading's name is unchanged.
Captures for both: `after/summary-*-390x844-100*` and `after/summary-*-320x568-200*`.

Rebased onto main 005c510 (PR 174, 181, 194, 196). The delete dialog's behaviour and order are PR 181's (Keep it first, onClose, Delete disabled while deleting and refocused after a failed delete, the sentence's margin and ink, the backdrop, grow-to-fit). L3's F12 line ("Couldn't save. Try again") still shows in the dialog when a delete fails. This branch adds only the large-print styling: the `--rule-control` edge, and Keep it at 52px to match Delete (main's 44px duplicate rule dropped). tests/22 is main's (PR 194). The earlier "dialog scrolls at 320/200%" finding is superseded by 181's grow-to-fit; see the new captures.

Rebased onto main 22356f1 (PR 187, slice 59 rename). The rename behaviour is PR 187's exactly (code and tests/87 unchanged): Save changes and Cancel under the box, Escape cancels, tapping away does nothing, busy Save with Cancel disabled and the box read-only, the growing phone textarea capped at min(title size, 40px) below 400px, the polite announcement. L3's old rename (blur cancels, its Save button, its error words) is dropped from CallScreen, the CSS and tests/83. The earlier "Scope (PM 05:09Z)" paragraph is superseded by this.
Large-print styling of the rename row: Save changes is `.button-primary` (ink fill, white 700, at least 56px, square); Cancel is `.button-secondary` (white, `--rule-control` ink edge, 2px or 3px in high contrast, at least 44px, square); the name box (input or phone textarea) has the `--rule-control` ink edge; disabled is 187's muted ink with a dashed edge, no opacity. These come from the base and 187's classes, so this branch adds no rename CSS of its own.
L3 parts this branch still carries on top of main: F5 (email status region and focus), F12 (failed to-do tick and failed delete say "Couldn't save. Try again"), F13 (writing status region, focus to the title), and the EVERYTHING_SAID_TAB constant.
