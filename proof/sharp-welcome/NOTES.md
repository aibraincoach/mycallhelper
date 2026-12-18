# Large-print look: Welcome

Before = main before the large-print look (9adc341). After = feat/sharp-welcome (main 7581e89 with PR 174, plus L5 and this slice).
Captures: `before/` and `after/`, named `<first|edit>-<size>-<100|200>-<normal|high>.png`. Phone sizes also
have a `-lower.png` scrolled to the form's end and "Say this". `fit.json` in each folder holds the
measurements for every cell (mid-word breaks, page overflow, Save and Skip size, lines and side padding, the
closing quote, the smallest target). Made by `tests/94-sharp-welcome-proof.spec.ts` (`SHARP_LABEL=before`
on main).

## SPEC item to implementation

| SPEC item | Where | Status |
|---|---|---|
| 1 Type: Atkinson, headings 800 -0.01em | base (globals, layout); welcome.module.css `.title`, `.sectionTitle`, `.sayThisTitle`, `.helperTitle` use `--heading-weight`/`--heading-tracking`; the phone `.title` now uses `--heading-tracking` (was -0.3px) | matched |
| 1 Bold body 700, body 400 | `.field label` 600 to 700, `.sayThisQuote` 600 to 700, `.helperTitleOptional` 500 to 400 (the face ships 400/700/800 only) | matched |
| 2 Colour: ink on white, no blue | base tokens; Welcome uses only tokens | matched |
| 3 Radius 0 | base (`--radius`, `--radius-control`) | matched |
| 4 Primary: ink, white 700, 56px, 16px 28px, no arrow | `.welcomeActions .primaryBtn` (base); the phone rule no longer forces Save's sides to 16px, so phones get 28px | matched |
| 4 (F8) narrow phones: slice 45 wins | `@media (max-width:359px)` at text steps 2-4: helper card sides 12px, Save sides 8px, Say this badge stacked; unchanged | matched |
| 5 Secondary: white box, `--rule-control` ink edge | Skip is `.text-button` (base, PR 151 markup: skipDock + ActionIcon), 16px phone sides | matched |
| 6 Inputs: white, 2px/3px ink, square | `.field input` (base) | matched |
| 6 Hints above the box, not placeholders | phones: hint lines above each box (slice 32) | **partly**: wide screens (500px and up) keep placeholders; tests/13, 49 and 54 require them. Ruling defaulted: keep. |
| 9 Focus ring 3px ink, 3px offset | `.primaryBtn:focus-visible`, `.text-button:focus-visible`, `.field input:focus-visible` | matched |
| 10 Pressable edges ink | inputs, Skip box; the helper card edge and the phone dock rule stay 1px ink | matched |
| Welcome: numeral in 40px #F2F2F2 square, 800 ink | `.stepBadge` font-weight 800 (`--color-brand-tint`) | matched; in high contrast the square is white (`--color-brand-tint` is #fff there, "as today") so only the numeral shows |
| Welcome: Good to know white, 1px #CFCFCF top rule, no tint | `.goodToKnow`: surface fill, `--rule-row` `--color-rule` top rule, padding 20px 0 0 | matched (rule is #000 in high contrast via `--color-rule`) |
| Say this (Listening item, applied here too): white, 2px ink edge | `.sayThisCard` border `--rule-control` `--color-control-border` (was 1.5px) | matched |

## Kept from review and follow-ups

- L5 (F9, F14): Save is disabled and `aria-busy` while saving, with the busy bar; Skip is enabled but inert.
  Merge conflict resolved by keeping the base's `text-button` class and dropping `disabled={busy}`.
- A disabled Save uses the base's treatment (PR 174 S2: white, muted ink text, dashed inset edge); a busy
  Save overrides it and stays ink with white words, so F9's "full strength" holds.
- Issue 185 (fixed here): at 1180 Save and Skip share a row again, by layout only. The helper card's flex
  basis goes 380 to 440px and the left column's 440 to 400px. tests/49:223's test.fail mark is removed.
  Side effect: the two columns now stack below a container of 868px (was 848px); 768/820 tablet
  portrait already stacked.
- Skip fix (found in the captures, also on the base): at 320x568 200% "Skip for now" plus its arrow was
  wider than the boxed Skip (288px) and spilled 14px past both edges in high contrast. Under 360px at text
  steps 2-4 (slice 45's cell) Skip's sides go 16 to 8px and its label may wrap, only between words, so the
  button grows taller. tests/84 asserts the label and arrow sit inside Skip's edges at 320x568 200%, both
  contrasts. 360px and wider are unchanged (360x640 200% fits on one line).
- Designer follow-up 04:42Z: `recorded.”` is wrapped in a `white-space: nowrap` span (`.keepTogether`),
  so the closing quote never sits alone. The visible text is identical.
- No word changes. Colour literals only in token files.
