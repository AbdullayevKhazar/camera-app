import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { analyzeRecipe } from '../portrait/analysis.mjs';
import { parseCube } from '../cube-parser.mjs';
import { similarity } from '../color-metrics.mjs';
import { measureStudioGradients } from '../studio-metrics.mjs';
import { goldenHour } from './recipes.mjs';

export function analyzeGoldenHour() {
  return goldenHour.map((recipe) => {
    const profile = analyzeRecipe(recipe);
    Object.assign(profile.report, measureStudioGradients(profile));
    return profile;
  });
}

export function compareWarm(profiles, references) {
  const folder = new URL('../../../modules/frame/ios/Looks/', import.meta.url);
  const production = ['Golden Hour', 'Desert', 'Latte', 'Sunprint', 'Vintage 90', 'Olive Film'].map(
    (name) => ({
      id: 'Production ' + name,
      cube: parseCube(readFileSync(new URL(name + '.cube', folder), 'utf8')),
    }),
  );
  return profiles.flatMap(({ id, cube }, i) =>
    [...profiles.slice(i + 1), ...references, ...production].map((other) => ({
      a: id,
      b: other.id,
      ...similarity(cube, other.cube),
    })),
  );
}
