# Wave C matrix vs mockups

Offline 48-config captures (`proof/wave-c/07c-matrix/matrix-*.png`) pair with static mockups under `design/mockups/`:

| Matrix capture | Mockup |
|----------------|--------|
| `matrix-phone-calm-100-off.png` | `design/mockups/phone-360x780.html` (calm) |
| `matrix-phone-careful-100-off.png` | same mockup, careful panel |
| `matrix-phone-stop-100-off.png` | same mockup, STOP panel |
| `matrix-ipad-landscape-*` | `design/mockups/ipad-landscape-1180x820.html` |
| `matrix-ipad-portrait-*` | `design/mockups/ipad-portrait-820x1180.html` |
| `matrix-laptop-*` | `design/mockups/laptop-1366x768.html` |

200% configs use `textStep` 4 (175%/200% band). High-contrast configs use `contrast: high`.

Automated checks per config: no page scroll, Advice block fits, newest note line visible, STOP never-dropped lines present, targets ≥ 44×44, no mid-word breaks (`tests/24-listening-matrix.spec.ts`).