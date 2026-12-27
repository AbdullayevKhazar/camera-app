# SDR LUT validation

Run from the project root with the project's Node version and npm. These tools read the source cubes and the catalogue directly. They never import or execute the generator.

| Command                                     | Purpose                                                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `npm run color:audit`                       | Print the current measurements and warnings independently of the baseline.                                                      |
| `npm run color:validate`                    | Compare the current catalogue with `baseline.json`. Exit nonzero for malformed data, missing profiles or any unreviewed change. |
| `npm run color:test`                        | Exercise transfer functions, parsing, sampling, intensity, metric fixtures and baseline comparisons. Also part of `npm test`.   |
| `npm run --silent color:audit -- --json`    | Stream one JSON object to stdout, including inputs, output patches, gradient measurements, all 231 pair distances and warnings. |
| `npm run --silent color:validate -- --json` | Include validation errors in the JSON and retain the failure exit status.                                                       |

In PowerShell, use `npm run --silent color:audit -- --json | ConvertFrom-Json` to inspect a report. Node can emit a module-type warning on stderr when loading the existing TypeScript catalogue. Keep stderr separate from JSON.

## Contract

The bundled 33³ creative transforms take and return **encoded SDR sRGB** in [0,1] per channel, with implicit opaque alpha. The offline model interprets every triple in RGB order. Inputs outside the declared domain fail. Bundled outputs outside the unit interval fail before measurement. No automatic transfer correction, display conversion, film operation or gamut mapping is included.

| Representation   | Role and boundary                                                                                                                                                                         |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Encoded SDR sRGB | Nonlinear D65 RGB codes for the existing recipes, LUT coordinates, reference intensity blend and SDR preview/JPEG targets.                                                                |
| Linear sRGB      | Same primaries and white point, transfer removed. Used for physical relative luminance comparisons in these tools.                                                                        |
| Rec.709 video    | Shares sRGB primaries and white point. The writer requests a Rec.709 transfer and matrix. Encoded sRGB and video samples must be interpreted with their own transfer, range and metadata. |
| Display P3       | Wider D65 RGB primaries with an sRGB transfer. A P3 display or input profile does not turn an sRGB LUT into a P3 transform.                                                               |
| HDR HLG          | Native HLG transfer with BT.2020 primaries, outside the SDR cube path.                                                                                                                    |
| Apple Log        | Native Apple Log transfer with BT.2020 primaries, separate from HLG and SDR. No Log conversion in this validator.                                                                         |

### Current native boundaries

Files below are under `modules/frame/ios/`.

- `Session.swift:78–105` requests sRGB when supported and prefers 8-bit full-range bi-planar 4:2:0 for SDR. `FrameModule.swift:469–485` hands camera buffers to Core Image, which handles YUV conversion. Check actual attachments, fallback formats, range and matrix on hardware.
- `Grade.swift` requests sRGB working and output spaces. For opaque pixels the reference blend is `source + mix × (cube(source) − source)` in encoded RGB. Zero skips sampling and one returns the full result. Film runs independently afterward. Compare mode bypasses both. The offline sampler does not emulate Core Image color matching.
- `PreviewRenderer.swift:120–141` grades a fitted, potentially reduced input and targets sRGB Metal output. `Thumbnail.swift:73–89` uses a small RGBA8 sRGB image with a full-strength cube and no film.
- `Photo.swift:80–95` decodes camera file data with orientation and writes graded sRGB JPEG. Check the input profile, JPEG tags and saved original codec separately. There is no explicit graded HEIF exporter.
- `Movie.swift:12–45,272–290` renders full-size BGRA8 to a Rec.709 target and requests HEVC with Rec.709 tags. Preview can consume that rendered surface instead of regrading. Compare decoded saved frames with both preview paths in a common space.
- `Direct.swift:6–18,34–52` selects a 10-bit video-range capture format and records native HLG HEVC or Apple Log ProRes 422. Verify actual output format, transfer, tags and monitoring separately.

See Apple's [Core Image filters](https://developer.apple.com/library/archive/documentation/GraphicsImaging/Reference/CoreImageFilterReference/index.html), [video color tagging](https://developer.apple.com/documentation/avfoundation/tagging-media-with-video-color-information) and [Apple Log](https://developer.apple.com/documentation/avfoundation/avcapturecolorspace/applelog).

## Reference mathematics

For unit sRGB code `c`, decode with `c / 12.92` through 0.04045 and `((c + 0.055) / 1.055)^2.4` above it. For linear `x`, encode with `12.92x` through 0.0031308 and `1.055x^(1/2.4) − 0.055` above it. See [W3C sRGB conversion functions](https://www.w3.org/TR/css-color-4/#color-conversion-code).

Apply weights (0.2126, 0.7152, 0.0722) to linear channels for [relative luminance Y](https://www.w3.org/TR/WCAG22/#dfn-relative-luminance). Apply those same weights directly to encoded channels for the recipe's luma proxy Y′. Only Y drives reversal detection.

`parseCube` reads one decimal 3D table with optional quoted TITLE, # comments and distinct per-axis DOMAIN_MIN/MAX headers before data. Defaults are zero and one. The offline size range 2–65 covers small fixtures and native dimensions. It rejects unsupported directives, 1D/shaper data, invalid ranges, duplicate headers, non-finite numbers and incorrect counts. Finite extended table values can be parsed for inspection. The camera reads only bundled 33³ binary tables. Text parsing is confined to offline tooling.

Sample coordinate `(p − min) / (max − min) × (N − 1)` selects a cell on each axis. Row index is `R + N × (G + N × B)`. The sampler interpolates red, then green, then blue in double precision. The maximum endpoint uses the last cell with fraction one. Core Image's actual interpolation and Float32 behavior need an independent iPhone comparison.

Identity and blend tests allow absolute error 1e−12, above accumulated double-precision rounding and far below five-decimal cube storage. The exact encoded breakpoint round trip allows 3e−8 because the two published thresholds are rounded independently.

## Methodology sdr-srgb-v1

Profile keys match catalogue names and recipe keys in `scripts/looks.mjs`. The fingerprint hashes UTF-8 cube text after CRLF normalization. All measurements use the shipped decimals at full intensity without film. JSON numbers round to eight decimal places **after** comparisons. No timestamps, random inputs or machine paths enter the report.

- **Limits.** Count exact zero and one hits by channel and nodes hitting any limit. Interior samples exclude every boundary face, leaving 31³ = 29,791 nodes per 33³ cube. Count each affected node once for the percentage. Per-channel counts can overlap. Hits indicate a clipping risk. They cannot estimate affected photograph area.
- **Ordering.** Compare Y along every positive lattice edge (104,544 per cube). A decrease greater than 1e−10 counts as a reversal. Count identical neighboring triples separately. A gray ramp with zero falls is nondecreasing and can contain flat regions.
- **Tone.** Black and white are output triples. Gray offset is the output at 0.5 minus 0.5 per channel. Count distinct rounded 8-bit Y′ levels at 256 uniform gray inputs. Contrast is the Y′ secant slope from 25% to 75%. Shadow separation is the slope from 0% to 12.5%. Highlight compression is one minus the slope from 87.5% to 100%. Negative values indicate expansion.
- **Gradients.** Ten paths in `reference-colors.mjs` have 1,024 steps each. Count the longest consecutive run with largest absolute channel change below 1e−10. Baseline arrays follow `rampOrder`. Detailed JSON includes Y falls and maximum channel step in normalized units (multiply by 255 for Phase 05.1 code units).
- **Synthetic patches.** Use the first 18 chromatic [ColorChecker sRGB values](https://en.wikipedia.org/wiki/ColorChecker#Colors) for aggregate ratios. Chroma is max−min. HSV saturation is chroma/max with black set to zero. Divide summed outputs by summed inputs separately for each metric. A chart limit hit is within 1e−9 of zero or one. Medium skin is the encoded midpoint of light and dark. Warm/cool samples vary red and blue oppositely by 10%. Additional fabric, neon, neutral, interior and primary probes do not change chart totals. These tests cannot establish real skin accuracy or calibrated photographic quality.
- **Similarity.** Each pair uses unweighted component RMS and peak absolute difference over the whole lattice scaled by 255. Store the nearest profile and RMS in the baseline. Keep all pairs and per-patch details in the on-demand report. Distances are numerical, with no perceptual equivalence threshold.

The Phase 05.1 definitions are retained for clipping, reversals, ramps, luma contrast, gray levels, chart chroma and pair RMS. HSV saturation and the explicit toe and shoulder measures are additions. The 12 profiles with interior limits and the 12 with reversals are separate sets. Desert has interior hits without reversals. Dusk has reversals without interior hits.

## Baseline review

Normal audit, validation and tests never write the baseline. Warnings describe existing measurements. Validation rejects even improvements until reviewed. Compare the detailed report against the old reference before accepting intentional changes. Investigate differences, review photographic evidence for creative changes and increment the methodology version if measurement definitions change.

Only an explicit `npm run color:audit -- --write-baseline` replaces the reference. Inspect its diff and review the pinned Phase 05.1 test expectations separately. The writer uses existing development Prettier and leaves LUTs untouched.
