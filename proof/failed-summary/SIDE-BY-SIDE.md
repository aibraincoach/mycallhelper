# #77 R4: failed-summary card, artboard beside build

Artboards: `design/failed-summary/` on PR #72's branch (copied to `artboards/`). Before: the designer's captures of the PR #109 build (saved text under the card). After: this build, from `tests/46-long-call-summary.spec.ts` with the designer's 1,888-character call (`call.txt`), the same sizes, steps and contrast.

| Cell | Artboard | Before (#109 R4 build) | After | Page / Delete top / button (after) |
|---|---|---|---|---|
| 1280-100 | ![](artboards/SummaryFailed.png) | ![](before-1280-100.png) | ![](after-1280-100.png) | 900 px / 738 px / 362x56 |
| 1280-200 | ![](artboards/SummaryFailedXL.png) | ![](before-1280-200.png) | ![](after-1280-200.png) | 1273 px / 1173 px / 687x79 |
| 360-100 | ![](artboards/SummaryFailedPhone.png) | ![](before-360-100.png) | ![](after-360-100.png) | 1110 px / 1010 px / 262x79 |
| 360-200 | ![](artboards/SummaryFailedPhoneXL.png) | ![](before-360-200.png) | ![](after-360-200.png) | 2618 px / 2518 px / 262x258 |
| 360-200-hc | ![](artboards/SummaryFailedPhoneXLHC.png) | ![](before-360-200-hc.png) | ![](after-360-200-hc.png) | 2618 px / 2518 px / 262x258 |

Tab view after pressing the button (artboard `SummaryFailedPhoneTab.png`): `after-360-100-tab.png`, `after-1280-100-tab.png`. The card keeps its sentence, the button is gone, the Everything-said tab is selected, and the page is at the top.

At 360 and 200%, the page is 2,618 px, the same as the designer measured for this design; the #109 R4 build was 11,645 px.

Differences seen: none in the card, the button or the page. In the after captures the top bar is the returning visitor's ("My calls") instead of the first-visit one, because of how the test opens the page; the card isn't affected.

## npm test (MCH_TEST_PORT=3116, env loaded)
488 passed, 38 skipped, 0 failed.

## After the review (focus ring, focus after the press)
npm test (MCH_TEST_PORT=3116, env loaded): 493 passed, 38 skipped, 0 failed.
