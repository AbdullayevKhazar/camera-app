# Phase 05.4.2 · Cinema

Run `npm run color:cinema` to generate the six 33³ cubes and `measurements.json` under `dist/calibration/cinema/`. Open `dist/calibration/soft-portrait/index.html` locally. Select **Cinema** and **Show production Cinema 35 on the left** for a direct comparison. The shared builder registers all collections on every run.

The [six recipes](recipes.mjs) use encoded SDR sRGB and the [Phase 05.3 generator](../generator/README.md). Each has its own tone curve, hue adjustments, split tones, skin mask and gamut knee. Noir retains muted color. Vintage uses a small lift to retain near-black separation. Use `npm run color:portrait:export -- "<downloaded-recipe.json>"` for an adjusted cube under `cinema/adjusted/`. Its intensity is baked in.

## Numerical checks

| Profile        | P95 / max off-grid error | Max ramp error | Mean absolute synthetic skin hue change |
| -------------- | -----------------------: | -------------: | --------------------------------------: |
| Cinema 35      |            0.339 / 1.483 |          1.775 |                                  0.251° |
| Cinema Teal    |            0.343 / 1.481 |          1.937 |                                  0.576° |
| Cinema Noir    |            0.117 / 0.323 |          0.420 |                                  0.601° |
| Cinema Gold    |            0.386 / 1.546 |          1.736 |                                  1.037° |
| Cinema Night   |            0.360 / 1.456 |          1.425 |                                  0.591° |
| Cinema Vintage |            0.339 / 1.412 |          1.654 |                                  0.871° |

Errors measure the largest absolute channel difference in 8-bit codes between analytical grading and trilinear sampling of serialized nodes. Each profile uses 4,096 off-grid probes, 17 ramps of 1,024 steps, separate saturated yellow and orange samples and nine synthetic skin probes. All six passed with zero endpoint hits, safety clamps, luminance reversals on 104,544 lattice edges, grayscale falls or flat ramp runs. The shipped Cinema 35 reference has 267 interior endpoint hits and 408 axis reversals.

Run `node --test tests/cinema.test.mjs` for regression checks. Compare real skin, night signage, white fabrics and fine shadow detail on device before considering production use. These experiments exclude native film effects, HDR and Log.
