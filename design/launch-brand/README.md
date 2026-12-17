# Product Hunt gallery, thumbnail and app icon in the #60 brand (#13, #24)

Owner-approved brand (Dec 17). Every app screen in the gallery is a real capture of the app (PR #117 build, the scripted listening source the tests use, no paid calls), with the #60 colour tokens from `design/brand/app-tokens.css` applied. **Ship those tokens before launch**, or the gallery shows colours the live app doesn't have.

Helper email is off in production, so no image shows or promises an email: STOP is captured with no helper set, and the summary has no "Email to Sarah" button.

## Upload to Product Hunt, in this order

| # | File (1270×760; `@2x` = 2540×1520) | Headline |
|---|---|---|
| 1 | `gallery/01-hero.png` | Notes for your phone calls. A STOP for scams. |
| 2 | `gallery/02-how-it-works.png` | Works with the phone you already have. |
| 3 | `gallery/03-notes.png` | Notes as you talk, in plain words. |
| 4 | `gallery/04-warnings.png` | "Be careful" first. STOP when it counts. |
| 5 | `gallery/05-summary.png` | A short summary after every call. |
| 6 | `gallery/06-my-calls.png` | Every call, remembered. |
| 7 | `gallery/07-eyes.png` | Made for older eyes. (phone at 200%, iPad at 200% in high contrast) |

Thumbnail / logo (240×240): `thumbnail-240.png`.

No real company appears: the caller is from "the phone company". Measured: no slide overflows 1270×760.

## App icon (#24)

`design/icon/icon.svg` is now the brand mark, full-bleed (iOS rounds the corners itself). Farthest white pixel on the 512 export: 183.7px from the centre, inside the 204.8px maskable safe circle.

For the builder (Next.js 15 metadata file conventions, https://nextjs.org/docs/app/api-reference/file-conventions/metadata/app-icons):

- `design/icon/icon.svg` → `app/icon.svg` (browser tab icon; today the app has none and the browser logs a 404)
- `design/icon/icon-180.png` → `app/apple-icon.png` (iPad and iPhone Home Screen)

## Remaking it

1. Copy `tools/capture.spec.ts` into `tests/` and run it with the repo's Playwright. It writes `src/`.
2. Run `python3 tools/slides.py && node tools/render.js` from a folder holding `src/`, `html/`, `out/` and `mch-mark.svg`.
