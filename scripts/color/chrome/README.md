# Phase 05.4.4 · Chrome calibration

Run `npm run color:chrome` to rebuild the six experimental 33³ LUTs and `measurements.json` in `dist/calibration/chrome/`. The shared studio remains at `dist/calibration/soft-portrait/index.html`. Choose Chrome and click **Show production Chrome on the left** to compare the shipped reference with the selected profile. Both views use the same local image. The thumbnails use the unedited tables at full strength.

The [six recipes](recipes.mjs) use the [Phase 05.3 generator](../generator/README.md) with normalized encoded SDR sRGB. Tone, OKLCH hue rotation, selective lightness and chroma, skin masks, neutral protection and smooth gamut compression are baked into each cube. The existing export command `npm run color:portrait:export -- "<recipe.json>"` writes adjusted Chrome recipes under `chrome/adjusted/` with intensity included.

## Clipping and separation

Production Chrome hits channel limits on **12,004 of 29,791 interior nodes (40.294%)**. Its original formula was evaluated independently and checked against all 35,937 shipped nodes to five-decimal precision. The original has 693 flat RGB edges and 21,033 luminance reversals across 104,544 positive-axis edges. The worst edge goes from (30,31,19) to (30,32,19) in lattice units. Green stays pinned at 1 while red and blue decrease, dropping linear relative luminance by 0.007046. The report retains counts for every axis and the largest 500 locations.

**Every new profile measured 0% interior clipping**, zero endpoint hits including the outer faces, zero safety clamps, zero flat lattice edges and zero axis reversals. Initial trials showed small reversals near dark reds and blues and larger drops near bright cyan. Adjusting the skin mask taper, blue lightness and rotation, upper tone curve and highlight chroma resolved the measured drops.

All seven grayscale ramps were monotone. On 17 additional 1,024-step ramps, production had 125 falling steps and a longest flat run of 224 steps. The six new tables had no falls or flat runs. Tests include saturated primaries and secondaries, yellow highlights, red to orange, foliage, water, sky, paint, reflected light, whites and near-black shadows. Three closed hue sweeps per profile remained forward-moving. The largest new output step was 0.344° per 0.25° input step.

| Profile    | Gray levels | Shadow / midtone / highlight slope | Mean / max skin hue shift | Mean skin chroma change |
| ---------- | ----------: | ---------------------------------- | ------------------------- | ----------------------: |
| Production |         233 | 0.687 / 1.131 / 0.721              | 2.74° / 5.82°             |                 +25.14% |
| Classic    |         242 | 0.887 / 1.058 / 0.870              | 0.31° / 0.60°             |                  +2.13% |
| Vivid      |         239 | 0.871 / 1.056 / 0.864              | 0.19° / 0.54°             |                  +2.68% |
| Deep       |         235 | 0.801 / 1.088 / 0.827              | 0.15° / 0.38°             |                  +2.70% |
| Street     |         239 | 0.840 / 1.083 / 0.878              | 0.11° / 0.18°             |                  +1.05% |
| Pacific    |         244 | 0.930 / 1.033 / 0.905              | 0.64° / 0.89°             |                  +0.04% |
| Editorial  |         242 | 0.873 / 1.063 / 0.839              | 0.19° / 0.39°             |                  +1.52% |

Slopes use encoded luma over the 0–12.5%, 25–75% and 87.5–100% intervals. Gray levels count distinct rounded luma codes over 256 samples. Hue shifts are absolute differences on nine synthetic skin probes. On neutral inputs from 90% to white, the maximum channel spread across the new profiles was below 0.06 of an 8-bit code.

## Chroma and interpolation

| Profile    | OKLCH C · P10 / median / P90 / P99 | Midtone gain | Mean / P95 / max RGB error | Yellow region max |
| ---------- | ---------------------------------- | -----------: | -------------------------- | ----------------: |
| Production | .081 / .174 / .275 / .312          |      +20.51% | .152 / 1.180 / 2.553       |             2.504 |
| Classic    | .067 / .140 / .213 / .249          |       +2.00% | .131 / .389 / 2.026        |             1.291 |
| Vivid      | .070 / .145 / .214 / .251          |       +7.64% | .173 / .489 / 2.482        |             1.525 |
| Deep       | .065 / .136 / .211 / .249          |       +1.23% | .137 / .397 / 2.083        |             1.082 |
| Street     | .064 / .132 / .212 / .251          |       +0.50% | .133 / .393 / 1.956        |             1.160 |
| Pacific    | .064 / .130 / .196 / .248          |       +0.92% | .139 / .410 / 2.325        |             0.672 |
| Editorial  | .064 / .133 / .217 / .256          |       +1.36% | .128 / .381 / 1.976        |             0.919 |

Chroma percentiles use the entire lattice. Midtone gain compares mean output chroma with the same 6,271 source nodes at L 0.35–0.70 and C 0.05–0.13. All six new looks increase mean chroma in that region. They are more restrained than the clipped production transform, particularly at high saturation. Vivid gives the largest midtone increase. Deep has the strongest midtone slope. Street cools shade and suppresses foliage, Pacific separates cyan and blue, and Editorial boosts magenta relative to red.

The Phase 05.3 comparison measures the maximum absolute channel difference between analytical and trilinear output at 4,096 seeded off-grid samples, in 0–255 codes. Vivid has the largest new maximum near muted yellow-green and a slightly higher mean error than production. The separate yellow region uses 6,160 inputs near the red face. On Classic, the pure yellow ramp near (0.984375, 0.984375, 0) crossed the compression knee between adjacent nodes. Reducing selective yellow and highlight chroma brought the ramp peak from 2.012 to 1.198 codes. Pacific's earlier compression reduced its sampled dark-blue maximum from 2.665 to 2.325 codes.

## Pairwise similarity

RMS distance uses all three encoded components at every lattice node in 0–255 units. Smaller numbers indicate closer tables. The matrix is symmetric.

| Profile   | Production | Classic | Vivid |  Deep | Street | Pacific |
| --------- | ---------: | ------: | ----: | ----: | -----: | ------: |
| Classic   |      28.76 |         |       |       |        |         |
| Vivid     |      27.58 |    8.41 |       |       |        |         |
| Deep      |      32.33 |    7.03 | 13.45 |       |        |         |
| Street    |      34.40 |    8.24 | 12.87 |  8.25 |        |         |
| Pacific   |      33.62 |   12.59 | 10.20 | 16.96 |  12.88 |         |
| Editorial |      34.27 |    8.74 | 15.01 |  6.97 |   6.58 |   16.38 |

## Review limits

These are synthetic measurements at full intensity. Sampled errors are not global bounds. Review dark fabrics in Deep, reflective paint and signs in Street, saturated water in Pacific, and reds beside real skin in Vivid and Editorial. Check yellow highlights, 8-bit banding, native interpolation and independently saved iPhone media before integration.

The studio includes Soft Portrait, [Cinema](../cinema/README.md), Golden Hour, Chrome and [Tokyo Night](../tokyo-night/README.md), with the shipped Cinema 35 kept separately. Run `node --test tests/chrome.test.mjs` for the focused checks and `npm run color:validate` for the unchanged production baseline.
