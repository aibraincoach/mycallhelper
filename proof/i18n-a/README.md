# Slice 49 phase (a): English into a dictionary, no visible change

Issue 14. Plan: slice 49 PLAN.md, phase (a).

## What changed

- `lib/i18n/en.ts`: every English word the app shows. It is a nested `as const` object with 14 sections, 184 strings and 13 small functions for plurals and sentences that take a value.
- `lib/i18n/index.ts`: `Messages` (the type of `en`, with each string widened to `string`), `Lang`, `pickLang`, `messages(lang)`. It is plain TypeScript, so the server (helper email, page metadata) can use it.
- `lib/i18n/react.tsx`: `LangProvider`, `useT()`, `useLang()`. `app/layout.tsx` wraps the page in `<LangProvider lang="en">`. The provider renders no markup.
- Screens read `useT()`. Pure helpers (`formatCallFacts`, `dayHeading`, `formatRowMeta`, `verdictLabel`, `listTitle`, `spokenElapsed`, `verdictCopy`, `todoItems`, `summarySpeechText`, `composeHelperEmail`) take an optional `t` that defaults to `en`.
- The old exported constants (`PROBLEMS`, `HEARING_COPY`, `VERDICT_COPY`, `SUMMARY_FAILED`, `FALSE_ALARM_NOTE`, `BANK_TODO`, `RECORDING_LINE`, …) are kept, now read from `en`. The existing specs import them unchanged.

## Proof method

- `capture.spec.ts` + `capture.config.ts` capture 38 screens and states. Each one is taken at 390x844 and 1180x820, at 100% and 200% text, and in normal and high contrast. The Aa sheet is captured at 390 only. That makes 300 cells.
- Each cell writes a full-page PNG and the page's text: `innerText`, plus every aria-label, title, placeholder, alt and value attribute, plus `document.title` and `<html lang>`.
- Two things change between runs, so they are masked in the PNG and normalized in the text: the listening timer and "I emailed Sarah at 8:45 PM".
- `compare.mjs <before> <after>` compares the PNGs byte for byte. Any pair that differs is decoded with zlib (no packages) and counted pixel by pixel, with the box that changed. The text files must be identical.

Run each capture alone, through the shared test queue, on port 3110:

    CAPTURE_DIR=<dir> MCH_TEST_PORT=3110 npx playwright test -c proof/i18n-a/capture.config.ts
    node proof/i18n-a/compare.mjs <before-dir> <after-dir>

To get the "before" set, run the capture on the base commit (b0c6043).

## Result

**Not yet run to completion.** The PM deferred this slice's testing (04:39Z), and the "after" capture was stopped while it waited in the queue.

- Before: all 300 cells captured on b0c6043.
- Determinism check on the base code: one earlier cell differed by 27 pixels. That was the hover look left on the button the test had clicked, so the capture now moves the mouse away before each shot.
- After: not run. Comparison counts: pending.
- Targeted specs: not run.

Until the comparison runs, this slice's claim of "no visible change" is unproven.
