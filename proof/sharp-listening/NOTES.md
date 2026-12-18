# Large-print look, Listening screen: where each SPEC item lives

Spec of record: `design/sharp/SPEC.md` (Listening section, plus Everywhere 5 and 9),
`design/sharp/tokens.css`, and the boards `listening-today-vs-sharp.png` and `stop-today-vs-sharp.png`.
The shared base (Atkinson, ink tokens, radius 0, the primary and secondary buttons, the top bar)
came from the base commit; this branch adds only the Listening screen on top of it.

Captures: `before/` (the shared base, no Listening changes) and `after/` (this branch), at 390x844
and 360x700, 100% and 200%, normal and high contrast, for `say-this`, `calm`, `calm-quiet` (in `quiet/`, after only), `careful`,
`stop` and `problem`. Each PNG has a JSON beside it with the fit result (`drops`, `fits`) and the
measured SPEC values. Made by `tests/73-sharp-listening-proof.spec.ts`.

## SPEC items

| SPEC item | Where |
|---|---|
| Listening pill: ink fill, white text, radius 0 | Base: `components/TopBar.module.css` `.pill` |
| Pill during a problem (issue 91 ruling): white, 2px ink edge (3px in high contrast), ink "!" | PR 177 (merged): `components/TopBar.module.css` `.pillProblem` already gives the large-print look, so this branch adds nothing there |
| "I can hear the call." slate, 1px #CFCFCF rule under it | `app/listening/listening-artboard.css` `.hearing-line` (`--rule-row` `--color-rule`; black in high contrast per tokens.css) |
| Advice and Notes split by a 3px ink rule, vertical side by side, horizontal stacked | `listening-artboard.css` `.advice` border-right (wide), `.notes` border-top (stacked) |
| Calm card: white, 3px `--color-ok-strong` edge, 12px left edge, check and title as before, no tint | `listening-artboard.css` `.status-card-ok` |
| Be careful card and STOP panel as before, radius 0; "I hung up" white with red text, radius 0 | Base (radius); unchanged otherwise |
| "Say this" reminder: white, 2px ink edge, radius 0 | `listening-artboard.css` `.reminder` (`--rule-control`, so 3px in high contrast like every control edge) |
| "I said it" is a secondary button | Base `.text-button` box; `listening-artboard.css` `.reminder-button` now 700 (was 800) to match secondary text |
| Notes title 800 at 1.15em | Superseded (designer, PR 176): no visible "Notes" title; it stays as a visually hidden h2 (`app/listening/NotesPanel.tsx`), and the tabs move up to the left (`.notes-switch`) |
| Older notes #4A4A4A 400, padding-left 12px behind a transparent 6px bar | `listening-artboard.css` `.note` (`--color-note-older`, `--rule-newest`) |
| Newest note: ink, 700, 6px ink left bar, padding-left 12px | `listening-artboard.css` `.note:last-child` |
| Be careful highlighted note keeps its amber fill and outline | Unchanged in `app/globals.css`; `.note.note-hot` keeps ink 700 text so the older-note grey does not reach it |
| Tabs: selected ink fill with white text; the other white with a 2px ink edge; radius 0 | `listening-artboard.css` `.tab-pill`, `.tab-pill-active` |
| Everywhere 9 / review F7: the ring stays white inside the STOP panel | `listening-artboard.css` `.advice-stop :focus-visible` (plus the existing white ring on "I hung up" and "This is a false alarm"); checked in tests/73 for both contrasts |

## Slice 57: the quiet card (PR 191 owns it)

PR 191 owns the quiet card: the designer's words (`lib/listening/hearing.ts` `QUIET_CARD`), the
card (`app/listening/AdvicePanel.tsx`, testid `status-quiet`), the `data-quiet-card` attribute,
the top line stepping aside, and the fit steps (`lib/listening/fit.ts` `QUIET_DROPS`: the
"Hang up if..." card, then on phones the Notes, then the second sentence, then the text whole
as a last resort; the heading never goes). This branch adds no quiet logic of its own. The
card is the problem card's neutral look (`.problem-card`), which the large-print look already
gives: white, ink edge (3px in high contrast), ink text, square; no amber, green or tick.

tests/73's `calm-quiet` cells check that look on 191's markup, the words, no drop of the whole
text, the full line at 100%, and the return to "No warning signs so far". Captures:
`quiet/calm-quiet-*`. At 2fd1d62 no cell needed heading-only (360x700 at 200% keeps the heading
and "Turn up..."; 390x844 at 200% keeps both sentences).

## 360x640 at 200%, calm with "Say this"

The matrix cell `phone-h640-calm-200` (both contrasts) was 16px short for the newest note's two
lines. A spacing fix passed at 2fd1d62; the designer then dropped the visible "Notes" title, which
frees its whole row (about 76px at 200%), so that spacing fix is gone again.

## Problem during Be careful and STOP

`problem-during-warning/`: Be careful and STOP with a listening problem (PR 177's pill; no card,
no strip), at 390x844 100% and 360x700 200%, STOP at 200% in high contrast. Each JSON has the fit.

## Rebase onto PR 174 at 308c3f0

The problem strip is reverted in the base, so its styling here is gone. This branch's own pill
problem state is gone too: PR 177 owns it, look included. tests/57
PhoneCarefulXL expects one drop step fewer than its board (the designer accepted it).

## Rulings and differences

- **Selected tab.** The listening board draws the selected "Notes" tab as a white box with a heavier
  edge, but SPEC text says the selected tab is ink fill with white text. SPEC text is built
  (the README says the source of truth is tokens.css plus SPEC.md). Designer to confirm.
- **Reminder and problem-pill edges in high contrast.** SPEC says 2px; both use `--rule-control`,
  so 3px in high contrast, as every other control edge does there.
- **tests/24-listening-matrix.** Its calm check still expected the borderless "I said it" of slice
  41 step 1; it now expects the secondary box (white, ink edge), per SPEC 5.
- No words changed.
