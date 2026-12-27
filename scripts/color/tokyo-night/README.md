# Phase 05.4.5 · Tokyo Night

Run `npm run color:tokyo-night` to generate six experimental 33³ tables and `measurements.json` under `dist/calibration/tokyo-night/`. Open `dist/calibration/soft-portrait/index.html` locally. Choose **Tokyo Night** and use **Show production Tokyo Night on the left** for the shipped reference. The midtone tint slider adjusts the strength of each recipe's own hue. Run `npm run color:portrait:export -- "<downloaded-recipe.json>"` to bake edits, including intensity, into `tokyo-night/adjusted/`.

The [recipes](recipes.mjs) use normalized encoded SDR sRGB, the [Phase 05.3 generator](../generator/README.md), hue-dependent OKLCH curves and smooth gamut compression. The transformations operate on individual colors. Rainy Tokyo grades existing surfaces and reflections. Bloom, halation, grain and lighting effects remain outside the LUTs.

## Tone and interpolation

Each experimental profile had zero interior clipping, zero endpoint hits, zero safety clamps, zero gray falls and zero reversals on 104,544 positive RGB edges. The production reference had 9,504 of 29,791 interior nodes at a limit (31.902%), 15,008 nodes requiring a clamp in the reconstructed formula and 15,185 luminance reversals.

| Profile             | Shadow slope | Highlight slope | Near-black gain mean / peak | Off-grid error P95 / max | Ramp max |
| ------------------- | -----------: | --------------: | --------------------------: | -----------------------: | -------: |
| Tokyo Night         |        0.834 |           0.831 |               0.878 / 1.074 |            0.407 / 1.702 |    2.224 |
| Cyberpunk           |        0.810 |           0.824 |               0.857 / 1.058 |            0.451 / 2.003 |    2.156 |
| Shibuya             |        0.889 |           0.849 |               0.949 / 1.038 |            0.411 / 1.758 |    2.318 |
| Midnight Blue       |        0.813 |           0.827 |               0.829 / 1.021 |            0.376 / 1.890 |    2.426 |
| Rainy Tokyo         |        0.929 |           0.829 |               1.028 / 1.113 |            0.348 / 1.184 |    1.538 |
| Neon Rouge          |        0.813 |           0.822 |               0.852 / 0.972 |            0.363 / 1.164 |    2.070 |
| Shipped Tokyo Night |        0.419 |           0.749 |               0.797 / 1.174 |            1.008 / 2.319 |    2.394 |

Slopes measure encoded luma over 0–12.5% and 87.5–100% gray. Errors compare trilinear sampling against the analytical transform in 8-bit RGB codes, using the largest channel difference. Each table has 4,096 off-grid probes plus 20 ramps of 1,024 steps. Across all 120 experimental ramps, there were no luminance falls or flat runs. The largest ramp error occurred on the Midnight Blue street lamp. Additional saturated yellow and orange boundary tests peaked below 1.34 codes.

Near-black gain measures the change in channel spread after subtracting each graded neutral. The 120 inputs permute (+1, 0, −1) codes around gray levels 1–20. A gain above 1 means greater sensitivity to that perturbation. Rainy Tokyo has the largest peak. Real noise depends on the sensor, ISO, exposure and upstream processing.

## Pairwise separation

RMS distances use all 35,937 RGB triples in 0–255 units. The studio and JSON include 15 internal pairs, six comparisons to production and 144 to all 24 earlier experimental profiles. No pair fell below the 6-code review threshold used for this screen. This heuristic does not predict perception in a particular scene.

| Profile       | Shipped Tokyo Night | Cinema Night | Cinema Teal | Chrome Street | Closest of all peers |
| ------------- | ------------------: | -----------: | ----------: | ------------: | -------------------- |
| Tokyo Night   |               37.45 |         7.47 |        6.77 |          9.34 | Cinema Teal 6.77     |
| Cyberpunk     |               38.99 |         9.31 |       12.30 |         14.65 | Cinema Night 9.31    |
| Shibuya       |               32.03 |        11.14 |        7.77 |         10.04 | Chrome Pacific 6.63  |
| Midnight Blue |               40.88 |         8.46 |       11.83 |         14.95 | Cinema Night 8.46    |
| Rainy Tokyo   |               38.68 |        11.01 |       10.50 |         16.55 | Midnight Blue 10.27  |
| Neon Rouge    |               41.97 |        13.68 |       11.67 |         10.23 | Sunset Glow 8.57     |

The closest two new grades are Tokyo Night and Cyberpunk at 9.55 codes. Check both on blue-lit streets. Compare Shibuya against Chrome Pacific under red signs.

## Limits

On nine standard skin-like patches per grade, the largest absolute hue change was 3.22°. Separate cyan, magenta and amber linear RGB gains probe three skin tones. Cyan can make the input almost neutral, where small changes produce large hue angles. Midnight Blue shifted the cyan-lit dark sample by about 60° with an OKLab a,b displacement of 0.0126. The largest displacement across all mixed-light samples was about 0.024. Inspect faces under colored LEDs, red lettering, dark pavement, noisy shadows and white signs in real iPhone previews and saved output. These SDR tests cannot establish HDR, Log or native rendering fidelity.

Run `node --test tests/tokyo-night.test.mjs` to repeat the focused checks.
