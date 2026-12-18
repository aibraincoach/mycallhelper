# Large-print look: My calls (feat/sharp-my-calls)

Before = main 7bcbe2d, the last main before the large-print base (PR 174) merged, so it shows
the look people know today. After = this branch on main 7581e89 (which includes PR 174).
Captures: `before/` and `after/`, `<state>-<width>x<height>-<100|200>-<normal|high>.png`, states
`empty`, `list` (calm, Be careful and STOP over Today and Yesterday), `search-hit` ("doctor"),
`search-miss`. `metrics-*.json` beside them hold the measured values (tests/63).

## SPEC items and where they are

| SPEC item | Code | Measured (after, 390x844 100%) |
|---|---|---|
| My calls: Start listening is primary | `.startButton` in app/my-calls/my-calls.module.css: ink fill, white, weight 700, `--button-primary-padding` | 80px tall, 27px text, 700, padding 16px 28px |
| Primary F8 (narrow phones) | `@media (max-width: 359px)` at text steps 2-4: sides 16px | 320x568 200%: padding 16px, no mid-word break in "listening" |
| Each day: 800 heading, 3px ink rule under it | `.callDayHeading` (`--heading-weight`, `--rule-bar`, `--color-text`) | 800, 3px rgb(17,17,17); high contrast 3px black |
| Rows on white, 1px #CFCFCF rules, no cards, no row borders, no radius | `.callDayRows > li + li` (`--rule-row` `--color-rule`), `.callRow` with no edge, padding 14px 0 | 1px rgb(207,207,207); high contrast 1px black |
| Status chips radius 0, colours as today | `.pill*`: `--radius`, edge `--rule-control` (tokens.css: "edge of every chip") | 2px edge, 0 radius; 3px in high contrast; colours unchanged |
| Titles 800, -0.01em | `.callRowTitle`, `.sectionTitle` | 800 |
| Item 6: inputs 2px/3px ink, radius 0; hint above the box, not a placeholder | `CallSearch.tsx`: `<p id="call-search-hint">` between label and box, `aria-describedby`, no placeholder; `.callSearchHint` | box 52px, 2px edge, 0 radius |
| Item 5: secondary actions are the ink box | Clear keeps globals `.text-button`; `.callSearchClear` 52px tall to match the box | 52px |
| Item 8: links ink, 2px underline | globals (base) | "Add a helper", "How to use this", "Try a sample call" |
| Item 9: focus ring 3px ink, offset 3px | `.shell :is(a, button, input, [tabindex]):focus-visible` (unchanged) | |
| Item 10: dividers decorative #CFCFCF | `.footer` top rule now `--rule-row` `--color-rule` (was 1px ink) | |
| F7: white ring on red STOP | Not applicable here: no focusable element on My calls is red. The STOP chip sits inside the row link, whose ring is drawn on white (ink, 18.88:1). Nothing touched the STOP panel. | |

Sizes: no font size changed. Contrast: text is #111 / #3A3A3A on white (18.88:1, 11.37:1); chips as main; press edges ink.

## Rulings I defaulted (designer to confirm)

1. Start listening stays 80px tall with its 27/29px text and the wave icon (not an arrow), weight 700 (the primary spec) instead of 800. The 56px is a minimum; nothing shrinks.
2. The search hint moves above the box at every width (SPEC item 6). Designer ruling on PR 192: it reads "For example, doctor" (was "Type a word, like doctor"). Welcome currently keeps placeholders on wide screens; that is the Welcome lane's call.
3. Row hover: the title underlines (2px, 3px offset, as links), since rows no longer have an edge. No fill.
4. "My calls" page title now ink (was slate #3A3A3A); day headings ink.
5. Chip edges use `--rule-control` (2px; 3px in high contrast), up from 1.5px, per tokens.css.
6. Rows have no side padding, so titles line up with the day heading; the focus ring sits 3px outside the row.

## Not matched / open

- At 320x568 200% the no-results line breaks inside the typed query `"zzzznotfound".` (a single 12-character token wider than the line). The same happens on main. A real-word query would wrap between words; nothing else on the screen breaks mid-word in any cell.
- The STOP and OK glyphs inside chips stay 16px at 200% (as on main); the text scales.
- The 208-cell tests/31 layout matrix was not run (scope: no full suites); tests/63 checks overflow, mid-word breaks and 44px targets in all 12 cells x 4 states.
- No My calls board in design/sharp/; built from SPEC text, tokens.css and app-sharp.css.
