# Phase 05.4.6 · Noir

Run `npm run color:noir` to generate six 33³ LUTs and `measurements.json` in `dist/calibration/noir/`. Open `dist/calibration/soft-portrait/index.html` and select **Noir**. Production Noir and Silver Mist are read-only references. Cinema Noir remains in Cinema and is available in either comparison menu.

The [recipes](recipes.mjs) use the [Phase 05.3 engine](../generator/README.md). It decodes normalized SDR sRGB, mixes linear RGB with positive normalized weights, shapes the cube root of that luminance and converts back to encoded sRGB. These weights affect every pixel with the same input color. They cannot identify faces, skies or other objects. The studio replaces color adjustments with three mixer weights on Noir. Intensity below 100% blends back the original color. Use `npm run color:portrait:export -- "<downloaded-recipe.json>"` for adjusted cubes in `noir/adjusted/` with intensity baked in.

## Tone response

| Grade                  | R / G / B weights in % | Gray levels | Shadows | Midtones | Highlights | Min skin gap | P95 / max error |
| ---------------------- | ---------------------- | ----------: | ------: | -------: | ---------: | -----------: | --------------: |
| Classic                | 27 / 61 / 12           |         247 |   0.968 |    1.035 |      0.891 |        35.94 |   0.065 / 0.137 |
| Contrast               | 19 / 73.5 / 7.5        |         236 |   0.811 |    1.135 |      0.866 |        40.84 |   0.089 / 0.123 |
| Portrait               | 43.5 / 46.5 / 10       |         247 |   1.006 |    1.017 |      0.842 |        34.57 |   0.062 / 0.139 |
| Silver                 | 22 / 53 / 25           |         246 |   0.953 |    1.045 |      0.922 |        34.36 |   0.067 / 0.127 |
| Street                 | 36 / 60.5 / 3.5        |         237 |   0.826 |    1.111 |      0.860 |        40.57 |   0.078 / 0.129 |
| 1975                   | 34 / 48.5 / 17.5       |         238 |   1.065 |    1.028 |      0.847 |        35.86 |   0.069 / 0.122 |
| Production Noir        | Legacy                 |         226 |   0.608 |    1.196 |      0.608 |        42.24 |   0.037 / 0.054 |
| Production Silver Mist | Legacy                 |         232 |   1.045 |    0.839 |      1.090 |        28.06 |   0.016 / 0.023 |

Gray levels count distinct rounded luma codes on 256 gray inputs. Slopes measure encoded luma across 0–12.5%, 25–75% and 87.5–100% gray. Skin gaps are the smallest adjacent dark-to-medium or medium-to-light code difference among base, warm and cool synthetic patches. Errors are the largest RGB component differences in 8-bit codes between direct grading and trilinear interpolation at 4,096 deterministic off-grid inputs per grade.

## Neutrality and gradient checks

Classic, Contrast, Portrait, Silver and Street have zero measured RGB spread at all 35,937 serialized nodes and on the 1,024-step gray ramp. The allowed normalized deviation is one nine-decimal serialization unit (10⁻⁹). Noir 1975 intentionally introduces a warm 68° OKLCH midtone tint with peak channel spread 1.804 codes. The black and white endpoints remain neutral. Its black level is about 0.61 code.

All six tables had zero interior clipping, endpoint hits, safety clamps, flat RGB edges and luminance reversals on 104,544 positive channel edges per grade. Positive mixer weights make linear luminance increase with each channel. A low blue weight in Street darkens blue objects while retaining a positive slope. The 78 ramps had no falls or flat runs before display quantization. The largest sampled ramp error was 1.676 codes in the first green interval of Noir 1975. Its lifted toe curves more sharply than the line between the first two lattice nodes.

## Saturated colors

Rounded output luma on the 0–255 scale. Orange and purple use a half-strength green or red channel respectively. The JSON also includes linear relative luminance and the full output triples.

| Grade    | Red | Orange | Yellow | Green | Cyan | Blue | Purple | Magenta |
| -------- | --: | -----: | -----: | ----: | ---: | ---: | -----: | ------: |
| Classic  | 144 |    172 |    240 |   206 |  222 |   95 |    117 |     170 |
| Contrast | 122 |    168 |    246 |   226 |  234 |   67 |     88 |     148 |
| Portrait | 177 |    194 |    241 |   182 |  199 |   88 |    123 |     194 |
| Silver   | 135 |    162 |    226 |   196 |  230 |  143 |    154 |     187 |
| Street   | 168 |    191 |    248 |   207 |  212 |   44 |     85 |     175 |
| 1975     | 162 |    181 |    232 |   188 |  213 |  118 |    140 |     192 |

Across a closed 1,536-step fully saturated hue sweep the largest adjacent luma change was 0.997 code. Peaks and valleys around this circle reflect the intended channel response.

## Catalogue overlap

RMS distances use all RGB components across the full serialized lattice, in 0–255 codes. The report includes all 630 unordered pairs of 36 experimental profiles plus 12 comparisons against the two production references. The closest Noir pair was Portrait and 1975 at 8.97 codes.

| Grade    | Production Noir | Cinema Noir | Production Silver Mist |
| -------- | --------------: | ----------: | ---------------------: |
| Classic  |           28.20 |       18.24 |                  17.47 |
| Contrast |           18.98 |       23.62 |                  16.73 |
| Portrait |           38.15 |       22.07 |                  26.66 |
| Silver   |           37.58 |       21.81 |                  25.23 |
| Street   |           28.33 |       22.30 |                  22.52 |
| 1975     |           37.47 |       19.97 |                  25.16 |

The studio lists all nine pairs below the existing six-code review threshold. All involve earlier profiles. Rich Natural and Chrome Classic were closest at 3.72. This screen prioritizes visual review and does not establish perceptual duplication. All profiles are retained.

Run `node --test tests/noir.test.mjs` for the focused checks. Verify real skin, dark hair, skies, specular reflections, near-black texture and saved iPhone output before production use. The offline tests exclude native film effects, HDR and Log.
