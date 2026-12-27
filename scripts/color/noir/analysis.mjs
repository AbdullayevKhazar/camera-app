import { measureRamp, similarity } from '../color-metrics.mjs';
import { black, white, chroma, encodedLuma, gradient, relativeLuminance } from '../color-space.mjs';
import { sampleCube } from '../cube-sampler.mjs';
import { analyzeProduction, analyzeRecipe } from '../portrait/analysis.mjs';
import { ramps, references } from '../reference-colors.mjs';
import { errorSummary } from '../studio-metrics.mjs';
import { noir } from './recipes.mjs';

// Full saturation in encoded sRGB. Include half-channel orange and purple.
const colors = {
  Red: [1, 0, 0],
  Orange: [1, 0.5, 0],
  Yellow: [1, 1, 0],
  Green: [0, 1, 0],
  Cyan: [0, 1, 1],
  Blue: [0, 0, 1],
  Purple: [0.5, 0, 1],
  Magenta: [1, 0, 1],
};
const paths = {
  gray: [black, white],
  shadows: [black, [0.125, 0.125, 0.125]],
  highlights: [[0.875, 0.875, 0.875], white],
  skin: [references['Dark skin'], references['Light skin']],
  sky: ramps.sky,
  ...Object.fromEntries(Object.entries(colors).map(([name, rgb]) => [name, [black, rgb]])),
};

function response(cube, input) {
  const output = sampleCube(cube, input);
  return { input, output, luminance: relativeLuminance(output), code: 255 * encodedLuma(output) };
}

// A hue circle has intended peaks and valleys. Measure adjacent differences,
// including the final magenta-to-red segment, instead of requiring one direction.
function hueContinuity(cube) {
  const vertices = ['Red', 'Yellow', 'Green', 'Cyan', 'Blue', 'Magenta', 'Red'];
  let maxStep = 0;
  let previous = response(cube, colors.Red).code;
  for (let i = 1; i < vertices.length; i++) {
    for (const rgb of gradient(colors[vertices[i - 1]], colors[vertices[i]], 256)) {
      const code = 255 * encodedLuma(sampleCube(cube, rgb));
      maxStep = Math.max(maxStep, Math.abs(code - previous));
      previous = code;
    }
  }
  return maxStep;
}

function measureNoir({ cube, direct, report, recipe }) {
  let maxSpread = 0;
  for (let i = 0; i < cube.data.length; i += 3) {
    maxSpread = Math.max(maxSpread, chroma(cube.data.subarray(i, i + 3)));
  }
  let graySpread = 0;
  for (const rgb of gradient(black, white)) {
    graySpread = Math.max(graySpread, chroma(sampleCube(cube, rgb)));
  }
  const skin = report.skin.map(({ name, input }) => ({ name, ...response(cube, input) }));
  const minSkinGap = Math.min(
    ...[0, 1, 2].flatMap((i) => [
      skin[i + 3].code - skin[i].code,
      skin[i + 6].code - skin[i + 3].code,
    ]),
  );
  const gradients = Object.fromEntries(
    Object.entries(paths).map(([name, [a, b]]) => [
      name,
      { ...measureRamp(cube, a, b), interpolation: errorSummary(gradient(a, b), cube, direct) },
    ]),
  );
  // Hue angles are undefined on the neutral axis. Use output luma for the chart.
  report.skin = skin;
  report.hue = report.hue.map(({ name, input }) => ({ name, ...response(cube, input) }));
  report.meanHue = report.maxHue = report.meanChroma = null;
  report.gradients = gradients;
  report.monochrome = {
    mixer: recipe?.monochrome ?? null,
    maxSpread,
    graySpread,
    minSkinGap,
    hueMaxStep: hueContinuity(cube),
    saturated: Object.fromEntries(
      Object.entries(colors).map(([key, rgb]) => [key, response(cube, rgb)]),
    ),
  };
}

export function analyzeNoir() {
  const profiles = [
    analyzeProduction('Noir', [1.29, 0, 0, 0, 0.018], 'production-noir', 'Production Noir'),
    analyzeProduction(
      'Silver Mist',
      [0.88, 0, -0.035, 0.02, 0.075],
      'production-silver-mist',
      'Production Silver Mist',
    ),
    ...noir.map((config) => analyzeRecipe(config)),
  ];
  profiles.forEach(measureNoir);
  return profiles;
}

export function compareCatalogue(profiles) {
  const grades = profiles.filter((p) => p.text);
  const references = profiles.filter(
    (p) => p.id === 'production-noir' || p.id === 'production-silver-mist',
  );
  const pairs = grades.flatMap(({ id, cube }, i) =>
    grades.slice(i + 1).map((other) => ({
      a: id,
      b: other.id,
      ...similarity(cube, other.cube),
    })),
  );
  const threshold = 6;
  const redundancy = {
    profiles: grades.length,
    pairs: pairs.length,
    threshold,
    flagged: pairs.filter((p) => p.rms < threshold).sort((a, b) => a.rms - b.rms),
  };
  const referencePairs = grades
    .filter((p) => p.recipe.family === 'noir')
    .flatMap(({ id, cube }) =>
      references.map((other) => ({ a: id, b: other.id, ...similarity(cube, other.cube) })),
    );
  return { comparisons: [...pairs, ...referencePairs], redundancy };
}
