import { similarity } from '../color-metrics.mjs';
import { decodeSRGB, encodeSRGB } from '../color-space.mjs';
import { sampleCube } from '../cube-sampler.mjs';
import { linearToLab, toPolar } from '../generator/oklab.mjs';
import { analyzeProduction, analyzeRecipe } from '../portrait/analysis.mjs';
import { ramps, references } from '../reference-colors.mjs';
import { measureStudioGradients } from '../studio-metrics.mjs';
import { tokyoNight } from './recipes.mjs';

const lights = {
  deepBlueNeon: [
    [0.01, 0.015, 0.19],
    [0.12, 0.42, 1],
  ],
  violet: [
    [0.05, 0.01, 0.13],
    [0.65, 0.27, 1],
  ],
  magentaNeon: [
    [0.15, 0.01, 0.1],
    [1, 0.14, 0.86],
  ],
  crimson: [
    [0.09, 0, 0.012],
    [1, 0.06, 0.18],
  ],
  cyanLED: [
    [0, 0.1, 0.14],
    [0.08, 1, 1],
  ],
  streetLamp: [
    [0.16, 0.075, 0.02],
    [1, 0.78, 0.36],
  ],
  darkSurface: [
    [0.015, 0.016, 0.018],
    [0.22, 0.23, 0.24],
  ],
  whiteSign: [
    [0.7, 0.74, 0.81],
    [1, 1, 1],
  ],
  pureRed: ramps.red,
  pureBlue: ramps.blue,
  pureCyan: ramps.cyan,
  pureMagenta: ramps.magenta,
};

// Remove the neutral grade before measuring how small chromatic perturbations grow.
// Six permutations of (+1, 0, -1) around each encoded gray code from 1 through 20.
function shadowGain(cube) {
  const gains = [];
  for (let code = 1; code <= 20; code++) {
    const gray = Array(3).fill(code / 255);
    const baseline = sampleCube(cube, gray);
    for (let up = 0; up < 3; up++) {
      for (let down = 0; down < 3; down++) {
        if (up === down) continue;
        const input = [...gray];
        input[up] += 1 / 255;
        input[down] -= 1 / 255;
        const delta = sampleCube(cube, input).map((v, i) => v - baseline[i]);
        gains.push((255 * (Math.max(...delta) - Math.min(...delta))) / 2);
      }
    }
  }
  return {
    samples: gains.length,
    mean: gains.reduce((a, b) => a + b, 0) / gains.length,
    max: Math.max(...gains),
  };
}

// Synthetic linear RGB gains approximate changes in illumination, not skin reflectance.
function mixedLight(cube) {
  const lab = (rgb) => linearToLab(rgb.map(decodeSRGB));
  const probes = [];
  for (const name of ['Dark skin', 'Medium skin', 'Light skin']) {
    for (const [light, gains] of Object.entries({
      cyan: [0.58, 1, 1.23],
      magenta: [1.16, 0.65, 1.17],
      amber: [1.24, 0.86, 0.5],
    })) {
      const input = references[name].map((v, i) => encodeSRGB(decodeSRGB(v) * gains[i]));
      const output = sampleCube(cube, input);
      const from = lab(input),
        to = lab(output);
      const hue = ((toPolar(to)[2] - toPolar(from)[2] + 540) % 360) - 180;
      // A small displacement near the neutral axis can produce a large hue angle.
      const chromaDistance = Math.hypot(to[1] - from[1], to[2] - from[2]);
      probes.push({ name, light, input, output, hue, chromaDistance });
    }
  }
  return probes;
}

export function analyzeTokyoNight(peers = []) {
  const original = analyzeProduction(
    'Tokyo Night',
    [1.21, 1.24, -0.08, 0.18, 0.025],
    'production-tokyo-night',
    'Production Tokyo Night',
  );
  const grades = tokyoNight.map((config) => analyzeRecipe(config));
  const profiles = [original, ...grades];
  for (const profile of profiles) {
    Object.assign(profile.report, measureStudioGradients(profile, lights), {
      shadowGain: shadowGain(profile.cube),
      mixedLight: mixedLight(profile.cube),
    });
  }
  const comparisons = grades.flatMap(({ id, cube }, i) =>
    [...grades.slice(i + 1), original, ...peers].map((other) => ({
      a: id,
      b: other.id,
      ...similarity(cube, other.cube),
    })),
  );
  return { profiles, comparisons };
}
