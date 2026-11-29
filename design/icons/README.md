# App icon: Verbuzo's buzzing V (chosen by the owner on 2026-11-29)

A glowing V for Verbuzo, in cream to honey yellow (#FEF3C7 to #FCD34D) with a white highlight, four short
buzz lines (#FDE68A) on either side, on deep violet (radial #8B5CF6 to #5B21B6 to #3B0764). It replaces
the tea glass of "Four Tongues" (2026-11-23), which replaced a white speech bubble on red and a four-tile
draft. The owner turned down bee designs and picked this from six other directions.

| File | Use |
| --- | --- |
| `app-icon-512.svg` / `.png` | Google Play store icon (512 x 512, full square; Play rounds the corners). |
| `app-adaptive-foreground.svg` | Android adaptive icon foreground and the start screen's mark (drawn at 0.62 so the buzz lines stay inside the round mask). |
| background colour `#4C1D95` | Android adaptive icon background and the launch splash (solid). |
| `app-monochrome.svg` | Android 13+ themed icon (single colour, alpha only). |

All shapes are plain paths: no fonts are needed to render them. `node scripts/icons.cjs` renders every
web, Android and iOS icon and the splash images from these files.
