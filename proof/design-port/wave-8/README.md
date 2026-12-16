# Design port wave 8 — Problem screens (§4.8)

Artboard source: `design/canvas/Problems.dc.html` (card layout; app shows one state per `/problem?kind=` route).

Screenshots from `tests/36-design-port-wave8-problems-proof.spec.ts`:

- States: **a**, **b**, **c**, **d**, **e**
- Viewports: **1280×1000** and **360** wide (taller at 200% text)
- Text steps: **0** (normal) and **4** (200%)

Files: `app-problem-<kind>-<1280|360>-<normal|xl>.png`

Inline **c** / **d** on the listening screen use the same `ProblemPanel` card (not in this matrix).

## Designer flags

| Flag | Decision |
|------|----------|
| Page h1 | **When something goes wrong** on `/problem` only (artboard gallery title); not shown inline while listening. |
| App chrome | Integrated `TopBar` vs artboard back + a11y header (Mic / Summary pattern). |
| Kind **a** body | **Allow** bolded per artboard; §4.8 wording unchanged. |

Regenerate: `MCH_TEST_PORT=3120 npm test`