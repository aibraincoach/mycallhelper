# Welcome wave 1 — designer proof

Regenerate (not in `npm test`):

```bash
MCH_TEST_PORT=3112 MCH_CANVAS_PORT=3199 npx playwright test -c playwright.design-port.config.ts
```

| File pattern | Meaning |
|---|---|
| `artboard-welcome-*` | `design/canvas/Welcome.dc.html` at viewport width |
| `app-welcome-*` | `/mycallhelper/welcome` first visit |
| `side-by-side-welcome-*` | artboard left, app right (Pillow stitch) |

**200% text:** canvas has no `WelcomeXL` artboard; artboard PNGs for `*-200` reuse the same static HTML reference. App sides use `textStep: 4`.

See `ARTBOARD-VS-PACKET.md` for copy/behaviour flags.