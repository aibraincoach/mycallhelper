# Wave A layout findings (ported UI on main, tests-only PR)

Matrix run: `MCH_TEST_PORT=3120 npx playwright test tests/31-layout-proof-wave-a.spec.ts` (~1.8m).  
**40 / 64 PASS**, **24 / 64 FAIL** — no app or CSS changes in this PR; UI follow-up needed.

## Welcome (16 cells) — taller welcome top bar

| Cells | Issue | Screenshot |
| --- | --- | --- |
| All `welcome-*` (16) | `top-bar` height **72–76px** on Welcome (`barWelcome` + subtitle); matrix expects **~60px** like other screens | `failures/welcome-*.png` |

**Suggested fix:** Design/product call — either accept taller welcome bar in the matrix (documented exception) or reduce welcome bar visual height in `TopBar` / tokens while keeping subtitle readable.

## Call summary — todo touch targets at 100% text (6 cells)

| Cells | Issue | Screenshot |
| --- | --- | --- |
| `summary-*-100-normal`, `summary-*-100-high` on 1180×820, 820×1180, 1366×768 (6) | Todo checkbox label bounding box **height 34px** &lt; **44px** minimum | `failures/summary-*-100-*.png` |

**Suggested fix:** Increase tap target on todo rows in `app/call/call-summary.module.css` (`.todoList label` / row padding), same intent as old #48 `globals.css` todo fix.

## Call summary — phone 200% text (2 cells)

| Cells | Issue | Screenshot |
| --- | --- | --- |
| `summary-360x780-200-normal`, `summary-360x780-200-high` | Horizontal overflow (**465px** &gt; **360**); “Everything that was said” control extends past viewport; mid-word breaks in transcript (`Canad|a`, `Revenu|e`, `warnin|g`) | `failures/summary-360x780-200-*.png` |

**Suggested fix:** Summary full-transcript affordance wrapping / overflow on narrow 200% viewports; optional `wbr` or copy breaks on long transcript strings.

## Passing surfaces

- **My calls** (32 cells): all PASS (including 360×780 @ 200%).
- **Allow microphone** (16 cells): all PASS.
- **Call summary** at **200%** on tablet/desktop (8 cells): PASS (todo targets OK at 200%).