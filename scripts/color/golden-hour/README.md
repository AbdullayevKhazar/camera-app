# Phase 05.4.3 · Golden Hour

Run `npm run color:golden-hour` to generate all six 33³ cubes and `measurements.json` under `dist/calibration/golden-hour/`. Open the existing `dist/calibration/soft-portrait/index.html` in Chrome. All studio build commands use the same entry point. Export edits with `npm run color:portrait:export -- "<recipe.json>"`. Golden Hour edits go under `golden-hour/adjusted/` with intensity baked in. Keep these experimental files separate from the shipped Golden Hour.

## Calibration

The [Phase 05.3 pipeline](../generator/README.md) operates on normalized, encoded SDR sRGB. Each [recipe](recipes.mjs) sets its own tone, three hue curves, saturation response, skin mask, neutral retention, split tones and compression knee. Sunset Glow only grades color. Spatial bloom and halation remain film effects.

All six serialized cubes had **0.000% interior clipping** on 29,791 interior nodes, zero endpoint hits on all 35,937 nodes, zero safety clamps and zero relative luminance reversals on 104,544 positive RGB edges. There were no grayscale falls, repeated adjacent RGB vectors or flat runs on the eight additional ramps. Each ramp has 1,024 steps. The ramps cover bright yellow, sunset orange, blue sky, saturated water, foliage, neutral whites, near black and saturated highlights.

| Profile     | Mean / P95 / max error | Yellow / orange max | Neutral / white spread | Max skin hue shift | RMS vs shipped Cinema 35 |
| ----------- | ---------------------- | ------------------- | ---------------------- | ------------------ | ------------------------ |
| Golden Hour | 0.135 / 0.426 / 1.865  | 2.046 / 0.353       | 9.159 / 0.262          | 2.70°              | 17.82                    |
| Honey       | 0.112 / 0.332 / 1.315  | 1.468 / 0.372       | 6.152 / 0.334          | 1.63°              | 21.21                    |
| Summer 98   | 0.145 / 0.397 / 1.585  | 1.250 / 0.381       | 5.607 / 0.222          | 1.01°              | 16.71                    |
| Amalfi      | 0.146 / 0.476 / 2.523  | 1.764 / 0.478       | 1.347 / 0.044          | 1.33°              | 18.78                    |
| Sunset Glow | 0.128 / 0.363 / 1.587  | 1.865 / 0.455       | 10.912 / 0.426         | 1.82°              | 23.17                    |
| Desert Gold | 0.136 / 0.422 / 1.587  | 1.580 / 0.336       | 10.982 / 0.617         | 2.45°              | 25.34                    |

Errors compare the trilinear sample of the parsed nine-decimal cube to the direct transform. They use the largest absolute RGB channel difference in 0–255 codes on 4,096 seeded off-grid samples. The two extra stress sets use 6,160 yellow-region and 3,360 orange-region inputs. Spread is the maximum difference between channels on a 1,025-point gray ramp and its upper 10%, respectively. Skin measurements use nine synthetic probes. Three closed OKLCH circles at 0.25° intervals gave zero backward steps and a largest step of 0.411°.

Golden Hour's worst yellow sample was (0.984375, 0.9765625, 0.390625). Five of its eight enclosing nodes entered gamut compression. Interpolation across that transition placed blue 2.046 codes above the direct result. At Amalfi's worst orange sample (0.921875, 0.5078125, 0.203125), all eight corners were compressed and blue differed by 0.478 codes. The largest seeded error was in Amalfi's red channel on a dark blue input near (0.144, 0.302, 0.402). These sample maxima are not global bounds.

## Similarity and review

The studio and JSON include all 15 new pairs and comparisons with Soft Portrait, the Phase 05.3 warm highlights and cinematic fixtures, and seven shipped references. RMS is computed across all RGB lattice components in 0–255 codes. Golden Hour and Honey are closest within the set at 7.79. Amalfi and Desert Gold are farthest apart at 23.04. These distances measure numerical difference. Perceived similarity depends on the image.

The [Cinema Gold](../cinema/README.md) comparisons measure RMS distances of 7.53 for Golden Hour, 7.75 for Honey, 15.57 for Summer 98, 18.38 for Amalfi, 11.14 for Sunset Glow and 6.62 for Desert Gold. Production Cinema 35 and the Phase 05.3 Cinematic warm-cool fixture remain separate references.

Review Golden Hour and Honey on the same portrait, Summer 98 on dark fabric and red signage, Amalfi on water and dark sky, Sunset Glow on smooth peach skies and Desert Gold on skin beside terracotta. Check white fabric under mixed light. Synthetic skin masks can also affect similar objects. Quantization and native sampling can change gradients. Physical iPhone previews and saved outputs still need independent checks.

Run `node --test tests/golden-hour.test.mjs` for regression checks and `npm run color:validate` to check the production baseline.
