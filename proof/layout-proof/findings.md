# Wave A layout findings — resolved on feat/12-layout-matrix

Final matrix: **64 / 64 PASS** (`MCH_TEST_PORT=3120 npm run test:layout`).

| Area | Resolution |
| --- | --- |
| Welcome bar height | Matrix expects **72px** (phone/portrait surfaces) or **76px** (1180×820, 1366×768) per **design/canvas/Welcome.dc.html** — no app change. |
| Summary todo @ 100% | `min-height: var(--control-min-size)` + row padding on `.todoList label` in `call-summary.module.css`. |
| Summary 360×780 @ 200% | Tab strip full width with wrapping labels; `overflow-wrap: normal` on summary prose; `break-word` only on saved full transcript. |

Before/after screenshots for the **8** previously failing summary cells: `before/` and `after/`.