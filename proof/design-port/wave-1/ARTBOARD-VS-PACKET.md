# Welcome wave 1 — canvas v2 (1797404406-469f)

Sources: `design/canvas/Welcome.dc.html` (1280) and `WelcomePhone.dc.html` (360) from `design/canvas-welcome-v2` / PR #54.

## Layout

| Viewport | Actions | Artboard |
|----------|---------|----------|
| ≥500px wide | Inline in helper card | Welcome.dc.html |
| &lt;500px wide | Pinned bottom dock, stacked full-width pills | WelcomePhone.dc.html |

## Copy

- **Good to know:** 3 bullets; storage line uses “this computer or tablet” (wide) vs “this phone” (narrow).
- **Recording:** “Say this when you start listening” card (Newsreader quote + helper line), not a list bullet.

## Regenerate proof

```bash
MCH_TEST_PORT=3112 MCH_CANVAS_PORT=3199 npx playwright test -c playwright.design-port.config.ts
```