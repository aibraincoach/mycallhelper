# Design port wave 7 — Call summary

Artboard source: `design/canvas/Summary.dc.html` (stop verdict layout).

App screenshots from `tests/35-design-port-wave7-summary-proof.spec.ts`:

- Verdicts: `ok`, `careful`, `stop` (with hung-up line)
- Viewports: **1280×1340** and **360** wide (taller at 200% text)
- Text steps: **0** (normal) and **4** (200%)

Files: `app-summary-<verdict>-<1280|360>-<normal|xl>.png`

## Designer flags

| Flag | Decision |
|------|----------|
| Emailed to Sarah | Artboard shows static “Emailed to Sarah at …” — **not shipped** until helper-email UI is designed (#6 / slice 13 UI). |
| App chrome | Integrated `TopBar` vs artboard back-to-My-calls header (same pattern as Mic / My calls waves). |

Regenerate:

```bash
cd /path/to/mycallhelper
MCH_TEST_PORT=3120 npm test
```