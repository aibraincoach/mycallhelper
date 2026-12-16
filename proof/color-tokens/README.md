# Slice 15 (#71): colour literals onto tokens, zero visible change

Every colour literal in `app/` and `components/` CSS and TSX (59: 58 hex plus one
`rgb()` shadow, in 11 files) now reads a token from `app/globals.css`. Every
token holds the literal's value from before the change, so nothing on screen
changes. Brand palette #60 (#72) can now change the values in `globals.css` only.

Baseline: `origin/main` at `032e024`.

## Literal counts

| | Before (032e024) | After |
|---|---|---|
| Colour literals outside `app/globals.css` | 59 (58 hex + 1 `rgb()`) | 0 |

Command: `grep -rniE '#[0-9a-f]{3,8}\b|(rgba?|hsla?)\(' app components --include='*.css' --include='*.tsx' | grep -v '^app/globals.css'`

## New tokens (all in `:root`, no high-contrast override)

None of these literals changed under `[data-contrast="high"]` before, so the new
tokens get no high-contrast override either. Mapping `#9e1b14` to `--color-stop`,
`#1f1f1c` to `--color-text`, `#8c897f` to `--color-border` or the greens to
`--color-ok` would have changed them, because high contrast overrides those
tokens (or, for `--color-ok`, it already holds a different value).

| Token | Value | Replaces |
|---|---|---|
| `--color-brand` | `#1f1f1c` | dark buttons, logo tile, check marks (6) |
| `--color-on-brand` | `#ffffff` | text and marks on brand and stop red (10) |
| `--color-brand-accent` | `#9bd162` | green mark on the logo tile (2) |
| `--color-control-border` | `#8c897f` | outline of secondary buttons and chips (5) |
| `--color-ok-strong` | `#2f5310` | green text and borders (6) |
| `--color-ok-strong-text` | `#24400b` | text on the light green tint (2) |
| `--color-ok-tint` | `#eef4e6` | light green panel (2) |
| `--color-ok-surface` | `#f3faf5` | summary "no warning" card (1) |
| `--color-careful-border` | `#9a6b00` | summary "be careful" card edge (1) |
| `--color-stop-mark` | `#9e1b14` | stop red that stays the same in high contrast (8, incl. 3 TSX SVGs) |
| `--color-stop-tint` | `#fdedeb` | summary stop card (1) |
| `--color-stop-deep` | `#5c0f0a` | dark red text on the stop tint (1) |
| `--color-mic-allow` | `#1a56c4` | browser "Allow" button in the mic picture (1) |
| `--color-mic-focus` | `#ffe58a` | highlight ring around that button (1) |
| `--shadow-dialog` | `0 10px 30px rgb(0 0 0 / 12%)` | mic picture browser card (1) |

Reused existing tokens, which have the same value in high contrast:
`--color-panel-border` (`#e2e0d8`, 7), `--color-surface` (`#ffffff`
backgrounds, 2), `--color-tint` (`#efeee8`, 1), `--color-text-muted` (`#45443e`, 1).
No other scope redefines any of these tokens.

The TSX SVG attributes (`fill="#9E1B14"`, `stroke="#9e1b14"`, `stroke="#FFFFFF"`)
became `style={{ fill/stroke: "var(--…)" }}`.

## Proof 1: pixel parity (60 screens)

`tests/38-color-token-parity.spec.ts` captures 15 screens × 1280×820 and 360×780 ×
normal and high contrast, at text step 100%:
welcome (first visit), welcome edit, my calls (seeded), summary ok / careful / stop,
problem a–e, allow-microphone, listening calm / careful / stop (scripted source).
It is skipped unless `COLOR_PARITY_DIR` is set, so plain `npm test` does not run it.
Captures are full page, with the clock fixed and reduced motion on.

`scripts/color-parity-diff.mjs <before> <after>` compares each pair: identical
bytes count as identical; any other pair is decoded and its differing pixels are
counted, with no threshold.

| File | What it shows |
|---|---|
| `baseline-stability.txt` | `before/` captured twice on main's code: **0 / 60 differ**. (A first try without the fixed clock and reduced motion had 3 / 60 differ, from the sound-bar animation and the "Emailed at" time. That's why both are set.) |
| `matrix-summary.txt` | `before/` (main's code) vs `after/` (this branch): **0 / 60 differ**. |
| `mutation-check.txt` | The instrument works: changing `--color-brand` by one unit (`#1f1f1c` → `#1f1f1d`) makes **48 / 60** captures differ. That change was reverted before the commit. |

`before/` and `after/` hold every capture. The two sets are byte-identical.

## Proof 2: value check for every replaced literal (all states)

Pixels prove only the states that were captured; hover, focus, disabled and
the email statuses were not. `tests/38-color-token-values.spec.ts` covers them:
for each of the 59 entries in `literal-map.json` (file, line, literal and token,
taken from this PR's diff), it compares the computed value of the literal with the
computed value of `var(--token)` at normal and at high contrast. All 59 match:
see `value-check.md`.

## Guard

`tests/38-color-literals-guard.spec.ts` fails if any CSS or TSX file under `app/` or
`components/` holds a hex colour (3, 4, 6 or 8 digits) or `rgb()`, `rgba()`,
`hsl()` or `hsla()`. The allow-list in the spec has one file:

| File | Reason |
|---|---|
| `app/globals.css` | the single source of colour tokens; values are defined here |

The guard fails on 032e024 (it lists all 59) and passes on this branch.
A second test in the same spec checks that the regex catches each literal form
and lets `var()`, `currentColor` and `transparent` through.

## Reproduce

```
MCH_TEST_PORT=3110 COLOR_PARITY_DIR=/tmp/before npx playwright test tests/38-color-token-parity.spec.ts   # on 032e024 + the spec
MCH_TEST_PORT=3110 COLOR_PARITY_DIR=/tmp/after  npx playwright test tests/38-color-token-parity.spec.ts   # on this branch
node scripts/color-parity-diff.mjs /tmp/before /tmp/after
MCH_TEST_PORT=3110 npx playwright test tests/38-color-literals-guard.spec.ts tests/38-color-token-values.spec.ts
```

## Test suite

See `npm-test.txt`: 402 passed, 22 skipped, 3 failed in a full run without the
app keys. All 3 failures were a 502 on the /demo path, because the keys were
missing. With `~/.config/mycallhelper/env` loaded, both spec files that failed
pass (60 / 60).
