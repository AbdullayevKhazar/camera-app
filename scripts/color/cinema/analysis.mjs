import { similarity } from '../color-metrics.mjs';
import { analyzeProduction, analyzeRecipe } from '../portrait/analysis.mjs';
import { ramps } from '../reference-colors.mjs';
import { measureStudioGradients } from '../studio-metrics.mjs';
import { cinema } from './recipes.mjs';

const cinemaRamps = {
  red: ramps.red,
  green: ramps.green,
  blue: ramps.blue,
  cyan: ramps.cyan,
  magenta: ramps.magenta,
  yellow: ramps.yellow,
  redOrange: ramps.redOrange,
  neonBlue: [
    [0.01, 0.015, 0.19],
    [0.14, 0.48, 1],
  ],
  neonPink: [
    [0.16, 0.01, 0.09],
    [1, 0.23, 0.81],
  ],
};

export function analyzeCinema() {
  const original = analyzeProduction(
    'Cinema 35',
    [1.13, 0.88, 0.06, 0.12, 0.035],
    'production-cinema-35',
    'Production Cinema 35',
  );
  const profiles = [original, ...cinema.map((config) => analyzeRecipe(config))];
  for (const profile of profiles)
    Object.assign(profile.report, measureStudioGradients(profile, cinemaRamps));
  const comparisons = profiles.flatMap(({ id, cube }, i) =>
    profiles.slice(i + 1).map((other) => ({ a: id, b: other.id, ...similarity(cube, other.cube) })),
  );
  return { profiles, comparisons };
}
