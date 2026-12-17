# Critique fixes #90, #92, #93

Drawn Dec 17 on the real app (PR #117 head 9663829) with the #60 brand tokens, by injecting the CSS below. "before/" holds what the build shows today. Capture specs are in tools/ (copy into tests/).

## #90 Green only means "No warning signs"
Measured today: the "Say this" reminder is already neutral (white, ink border), and the Start icon turns white once the #60 tokens land (`--color-brand-accent: #FFFFFF`). One green use is left: the "I can hear the call." line is #2F5310.
Fix: `.hearing-line` uses `var(--color-muted)` (slate #3E4654 on #FAF7F2, about 9:1). The quiet state ("I can't hear the call") keeps its amber text. Boards: listen-ipad.png, listen-phone-200.png.

## #92 High contrast boxes get the thick black outline
Measured today: search and the three Welcome inputs are 1px #8C897F in high contrast (1.5px from welcome.module.css, `--color-control-border` never changes in high contrast).
Fix: in `[data-contrast="high"]` set `--color-control-border: #000000`, and text inputs use `border-width: var(--color-border-width)` (3px). Normal mode is unchanged. Measured after: every input 3px #000. Boards: mycalls-hc-ipad.png, mycalls-hc-phone-200.png, welcome-hc-ipad.png, welcome-hc-phone-200.png.

## #93 A call that isn't on this device
Today: `/call` with no id is blank; `/call?id=abc123` shows a bare "Call not found.".
Fix, for both cases: page title "I can't find this call" (the app's display heading, as on the problem screen), one line "Calls are saved only on the device that heard them.", then a primary button "Go to My calls" linking to /mycallhelper. No card. Measured: nothing scrolls on any size; button bottom at 255px (iPad), 418px (laptop 200%, of 768), 671px (phone 200%, of 780).
Boards: missing-ipad.png, missing-ipad-hc.png, missing-ipad-p-200.png, missing-laptop-200.png, missing-phone-100.png, missing-phone-200.png.
