import { similarity } from '../color-metrics.mjs';
import { decodeSRGB } from '../color-space.mjs';
import { linearToLab } from '../generator/oklab.mjs';
import { analyzeProduction, analyzeRecipe } from '../portrait/analysis.mjs';
import { ramps } from '../reference-colors.mjs';
import { measureStudioGradients } from '../studio-metrics.mjs';
import { chrome } from './recipes.mjs';

const saturatedRamps = {
  red: ramps.red,
  green: ramps.green,
  blue: ramps.blue,
  cyan: ramps.cyan,
  magenta: ramps.magenta,
  yellow: ramps.yellow,
  redOrange: ramps.redOrange,
  reflectedLight: [
    [0.52, 0.56, 0.6],
    [1, 1, 1],
  ],
  bluePaint: [
    [0.04, 0.06, 0.32],
    [0.15, 0.54, 1],
  ],
};

function lab(rgb) {
  return linearToLab(Array.from(rgb, decodeSRGB));
}

// Use a fixed input selection for the midtone comparison. Full-lattice
// percentiles also capture the very saturated faces of the unit cube.
function distribution({ data, size }) {
  let source = 0,
    target = 0,
    count = 0;
  const values = [];
  for (let i = 0; i < size ** 3; i++) {
    const [L, a, b] = lab(
      [1, size, size * size].map((step) => (Math.floor(i / step) % size) / (size - 1)),
    );
    const [, u, v] = lab(data.subarray(i * 3, i * 3 + 3));
    const c = Math.hypot(a, b),
      out = Math.hypot(u, v);
    values.push(out);
    if (L >= 0.35 && L <= 0.7 && c >= 0.05 && c <= 0.13) {
      count++;
      source += c;
      target += out;
    }
  }
  values.sort((a, b) => a - b);
  const at = (p) => values[Math.ceil(values.length * p) - 1];
  return {
    p10: at(0.1),
    median: at(0.5),
    p90: at(0.9),
    p99: at(0.99),
    midtoneSamples: count,
    midtoneGainPercent: 100 * (target / source - 1),
  };
}

export function analyzeChrome() {
  const original = analyzeProduction(
    'Chrome',
    [1.2, 1.32, 0.012, 0.035, 0.012],
    'production-chrome',
    'Production Chrome',
  );
  const profiles = [original, ...chrome.map((config) => analyzeRecipe(config))];
  for (const profile of profiles) {
    Object.assign(profile.report, measureStudioGradients(profile, saturatedRamps), {
      distribution: distribution(profile.cube),
    });
  }
  const comparisons = profiles.flatMap(({ id, cube }, i) =>
    profiles.slice(i + 1).map((other) => ({ a: id, b: other.id, ...similarity(cube, other.cube) })),
  );
  return { profiles, comparisons };
}
