
---

# Part B: the "Start the sample call" screen (second PR, on top of Part A)

## What changed
- `/demo` creates and resumes the sample's audio itself. If the audio is running within 400 ms, it
  goes straight to the sample, and the screen below is never shown. Otherwise it shows one button,
  "Start the sample call", and the press resumes the audio, inside the press.
- The audio context is kept for the page session, so the listening screen uses the one that was
  started. A sample link with no started audio (a pasted `/listening?demoSample=1` link, or a
  reload) goes back to `/demo`, never to the microphone.
- In-app "Try a sample call" creates the audio inside its own click (needed on Safari; in Chrome it
  already worked, and still does, with no start screen).
- Leftover samples are tidied: a sample start deletes every other unfinished sample, and My calls
  deletes unfinished samples older than 10 minutes, so a closed tab's leftover no longer hides "Try a
  sample call". Unfinished means demo, no `about`, and no `summaryFailed`. Real calls and finished
  samples are never touched.

## Built to the designer's artboards
Artboards: `design/sample-start/` on PR #72's branch (current palette; the Brand board is not
built). They are rendered in `artboards/`, the build in `start-screen/`, and each pair in
`side-by-side/` (artboard left, build right) at the artboard sizes: PadL 1180x740, PadP
820x1100, Lap 1366x630, Phone 360x700, each at 100% and 200% text. The build is also captured in
high contrast.

Differences, all deliberate:
- **Top bar:** the artboards draw pill-shaped bar buttons with a back chevron. The build uses the
  app's current top bar, which this slice does not change.
- **Phone side padding:** 32px in the build (the app's padding on every phone screen today), 16px
  on the artboard, so the phone text wraps slightly differently.
- **Phone, biggest text:** the artboard pins the button at the bottom at 200%. The build pins it at
  175% and 200% on phones, since 175% also pushes the button below the fold.

## Tests
- `tests/43-demo-start-screen.spec.ts`: a direct `/demo` shows the screen, and a real click starts
  the sample. A pasted sample link shows the screen and never asks for the microphone. In-app "Try a
  sample call" never shows the screen. The browser rule is modelled: `resume()` only works after a
  trusted click. Headless Chromium's own suspension depends on timing, and Playwright's
  `evaluate()` grants user activation, so neither is a reliable condition. Captures:
  `DEMO_START_SHOTS=1`.
- `tests/42b-demo-reload.spec.ts`: a browser that starts audio by itself never sees the screen.
- `tests/42-demo-path.spec.ts`: tidy cases (old leftover gone and the link back; fresh, finished
  and real calls kept; a sample start removes other leftovers).

## Live run (the one approved paid run)
Headed Chromium (Xvfb), default autoplay policy, real keys, direct `/mycallhelper/demo` on the dev
server, nothing evaluated in the page before the press. Result: **this Chromium started the audio
by itself**, so the start screen was not shown and there was nothing to click. The sample then ran
on the real path: Be careful at 13.1 s, STOP at 18.1 s, summary at 26.7 s after the audio started
(`live/`). The press path in a browser that suspends (the owner's Chrome) is covered by the modelled
test, but not yet seen in a real browser. It needs one check on the preview or after deploy: open
`/demo` directly in that Chrome and press the button.
