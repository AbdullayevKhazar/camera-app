# Experimental SDR LUT generator

These are development fixtures. The generator has no runtime camera imports. It reads the [Phase 05.2 contract](../README.md) through the shared conversion, parsing, sampling and measurement modules. Production looks, the catalogue, the previous generator and the numerical baseline have separate lifecycles.

| Command                                    | Behavior                                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `npm run color:generator:test`             | Check the transforms, corner cases, serialized identities and eight 33³ fixtures.                                          |
| `npm run color:generate:experimental`      | Write only the fixture set to ignored `dist/experimental-luts/33/`. Reruns replace these experimental files.               |
| `npm run color:compare`                    | Generate in memory, parse the formatted data, measure each fixture and print the production baseline summary.              |
| `npm run --silent color:compare -- --json` | Stream the detailed report including the worst interpolation sample, largest axis drop, skin outputs and per-ramp results. |
| `npm run color:validate`                   | Verify production assets against the independently maintained Phase 05.2 baseline.                                         |

Generation and comparison accept `--size=17`, `--size=33` or `--size=65` after npm's `--`. Each size has its own folder. The default stays at 33. The commands never run `scripts/looks.mjs` or refresh the reviewed baseline.

## Author a recipe

Test a new configuration in a local Node ES module next to these files. Leave the eight regression fixtures fixed. The pure generator returns text and diagnostics without writing a file. Keep any local exports in the ignored experimental directory.

```js
import { recipe } from './recipe.mjs';
import { compare } from './comparison.mjs';
import { generate } from './cube-writer.mjs';

const probe = recipe({
  id: 'warm-probe',
  version: 1,
  name: 'Warm probe',
  family: 'experimental',
  input: 'sRGB',
  tone: { contrast: 1.06, toe: 0.1, shoulder: 0.18, pivot: 0.55 },
  hue: { rotation: { green: 3 }, chroma: { yellow: -0.08 } },
  chroma: { vibrance: 0.12, protection: 0.8 },
  neutral: { tint: 0.15 },
  skin: { strength: 0.7 },
  split: { highlights: { hue: 68, strength: 0.01 } },
  gamut: { knee: 0.82 },
});
const report = compare(probe, 33);
const { text, stats } = generate(probe, 33);
```

Choose a unique lower-case ID and positive integer version. The collection checks ID uniqueness. `recipe.mjs` lists numeric settings as [default, minimum, maximum]. The validator rejects unknown fields, invalid numeric types and ranges, unsupported inputs and degenerate masks or channel mixes. The resolved recipe is immutable. Inspect the returned metrics, gradients, skin samples, worst reversal, interpolation and clamp statistics before judging a probe. Treat the sample budgets in the tests as regression checks for this fixture set only.

## Processing order and domains

1. **Input.** Unit encoded SDR sRGB, opaque RGB only. A recipe with no creative changes returns the original codes exactly, including boundary colors. This bypass avoids needless compression. An active recipe applies its gamut knee across the image, including already saturated hues with no local edits. Never supply HLG, Display P3, Rec.709 video codes or Apple Log directly.
2. **Decode once.** Phase 05.2 converts sRGB to linear D65 RGB. The color branch uses [Ottosson's OKLab transform](https://bottosson.github.io/posts/oklab/) with normalized matrix row sums, cube-root cone responses and the corresponding inverse matrices. Differences from the middle channel preserve the achromatic axis. OKLCH uses chroma magnitude and hue in degrees. Direction becomes immaterial below chroma 1e−12.
3. **Tone.** On each side of the pivot, run from the endpoint to the pivot in a local coordinate u. The mapping is `u + (contrast − 1)(u − 1)u² − depth × u(1 − u)^(2 + 6s)`. Shadow depth and s are toe and softness. Highlight depth and s are shoulder and rollOff. Larger s localizes the bend closer to the endpoint. Both halves meet at the pivot with the same slope. The allowed parameter ranges keep the derivatives positive. Lift adds `lift × (1 − t)²` before scaling into blackPoint through whitePoint. The latter two are bounds on perceptual L. Lift raises the actual floor. This reshapes available detail and cannot reconstruct clipped inputs.
4. **Color.** Use original L, C and hue for control masks so adjustments do not chase shifted colors. Periodic cubic smoothstep interpolation links the eight OKLCH anchors in `recipe.mjs`. Rotation is in degrees, lightness offset tapers by `4L(1−L)`, and chroma uses base-two stops. Global, selective and tonal controls combine with vibrance. Tonal weights are quadratic Bernstein weights. Vibrance fades with chroma. High-chroma protection limits boosts. Near-black edits taper below source L 0.28.
5. **Protection and tint.** A soft skin-like region multiplies circular hue, chroma and lightness windows. Width is a hue half-width in degrees. Softness is the fraction of each window used for its transition. The region reduces color edits without remapping subjects to a fixed hue. A cube cannot distinguish skin from similarly colored objects. Neutral strength protects low chroma. Explicit tint allows some split color back onto grays. Split windows overlap around independently configurable centers with half-widths, softness and a common balance offset. Their vectors add in OKLab, tapering at both ends.
6. **Monochrome alternative.** Normalize nonnegative linear RGB weights and take the cube root of their weighted sum to obtain neutral OKLab L. Apply the same tone curve. Only explicit monochrome toning activates split vectors. Untoned output has equal RGB channels.
7. **Gamut and output.** Compress chroma before the inverse sRGB transfer. Encode exactly once. All arithmetic uses JavaScript doubles. Serialize nine decimal places in red-fastest order with unit domain, TITLE, size and a comment containing ID and version. The Swift loader supplies opaque alpha. Confirm Float32 parsing and actual Core Image interpolation on iPhone.

## Gamut boundary

At a candidate L the neutral linear value is L³. Divide each channel's departure from neutral by its available headroom toward zero or one. Require the sum of fourth powers to stay at or below one. This conservative inner surface rounds off competing RGB faces. It can desaturate edge colors earlier than the exact sRGB hull.

Search by 36 bisections in C from 0 to 1 with fixed hue. Near blue, linear red can cross zero twice. The additional empirical upper bound on C/L is `0.55 + 0.025d + 0.002d²`, where d is wrapped hue minus 264°. It keeps the search on the branch adjacent to gray. The swept-hue regression probes this region.

Through L 0.64 the ray holds lightness constant. In highlights it gradually tilts toward a darker neutral as C decreases. Slope rises to 0.38 by L 0.90 and is bounded to keep the neutral anchor away from black and continuous at white. This trades some highlight lightness for smoother interpolation. The report exposes maximum L loss. Severe stress settings can visibly darken highlights.

For limit B, start K = knee × B and width W = B − K. Below K, C is unchanged. Above K use `K + W × (C − K) / (W + C − K)`. The join has unit slope and the tail approaches B smoothly. A zero radius yields gray. Record maximum excess outside linear [0,1] before and after the final safety clamp separately. An excess above 1e−12 aborts generation. The fixture tests require zero clamp events.

## Validation and known limits

The [existing metric definitions](../README.md) apply to parsed output. Comparisons include 4,096 identical seeded off-grid RGB triples per fixture. Each error is the largest absolute encoded component difference between the analytical transform and the parsed cube's trilinear sample, multiplied by 255. Report arithmetic mean, nearest-rank 95th percentile and maximum. These are code differences, not perceptual distances. The fast identity is also checked at every node for 17³, 33³ and 65³. Double-precision tests allow 1e−12, with 1e−7 for rounded published primary coordinates. Nine-decimal serialization can introduce 5e−10 per channel.

During development a fixed-lightness, sharp RGB boundary changed rapidly near saturated yellow. The stress maximum reached 42.7 codes around (0.983, 0.989, 0.598). Rounding the boundary and allowing highlight tilt reduced that error without changing dimensions. The final stress maximum is about 6.15 codes near dark blue (0.015, 0.025, 0.129). Inspect the direct and sampled triples in the JSON before changing the curve or sampling density.

Interior hits, gray falls, flat test ramps and safety clamps fail the experimental comparison. Positive RGB-axis steps can still lower relative luminance under hue editing and gamut compression. The report records their counts and the worst drop with axis and ending lattice coordinates. Decrement that coordinate by one to reproduce the edge. These and near-boundary color changes require review before commercial calibration. A synthetic pass cannot establish photographic quality, device interpolation or preview/export agreement.
