# The designer's canvas — the source of truth for every screen

These files are an exact export of the designer's canvas **"My Call Helper mockups"**
(https://claude.ai/artifact/Pwdm9p1uxok6BDzCKDRBR9), taken on Dec 16, 2026, 2:20 PM MYT, version 1797336684-6c95; updated Dec 16, 3:00 PM MYT to version 1797404406-469f (Welcome recording card, WelcomePhone added).

**Designer gate:** every UI screen in the app is built from these artboards and signed off by the designer
before it merges. `design/mockups/` (builder-made HTML) is not designer work and is not a source for UI.

| Artboard | Screen | Size |
|---|---|---|
| `Welcome.dc.html` | First visit | page, 1280 wide |
| `WelcomePhone.dc.html` | First visit, phone | 360×700 |
| `Mic.dc.html` | Allow the microphone | page, 1280 wide |
| `PadLHome`, `PadPHome`, `LapHome`, `PhoneHome` (+`XL`) | My calls | 1180×740, 820×1100, 1366×630, 360×700 |
| `PadLListen`, `PadPListen`, `LapListen`, `PhoneListen` (+`XL`) | Listening | same sizes |
| `PadLStop`, `PadPStop`, `LapStop`, `PhoneStop` (+`XL`) | STOP | same sizes |
| `Summary.dc.html` | Call summary | page, 1280 wide |
| `Problems.dc.html` | When something goes wrong | page, 1280 wide |

`XL` = the biggest text step. `canvas.json` is the canvas index (frame sizes, titles and the designer's eye-flow notes).
Each artboard is static HTML with inline styles; it loads the designer tool's runtime (`support.js`), which is not in this repo,
so read the markup and styles directly. Fonts: Inter and Newsreader from Google Fonts.

If the designer changes the canvas, re-export it here in its own PR; never hand-edit these files.
