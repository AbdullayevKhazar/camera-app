import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { URL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { looks } from '../../src/features/filters/looks.ts';
import { parseCube } from './cube-parser.mjs';
import { measureCube, similarity } from './color-metrics.mjs';
import { ramps, references } from './reference-colors.mjs';

const directory = new URL('../../modules/frame/ios/Looks/', import.meta.url);
export const baselineUrl = new URL('./baseline.json', import.meta.url);
export const readBaseline = () => JSON.parse(readFileSync(baselineUrl, 'utf8'));

function rounded(key, value) {
  if (typeof value !== 'number') return value;
  if (!Number.isFinite(value)) throw new Error('Non-finite measurement at ' + key);
  return Number(value.toFixed(8));
}

export function audit() {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.cube'))
    .sort();
  if (
    new Set(looks).size !== looks.length ||
    !isDeepStrictEqual(files, looks.map((name) => name + '.cube').sort())
  )
    throw new Error('Bundled cubes and looks.ts catalogue disagree');

  const profiles = {},
    samples = {},
    cubes = [];
  for (const id of looks) {
    try {
      const text = readFileSync(new URL(encodeURIComponent(id) + '.cube', directory), 'utf8');
      const cube = parseCube(text);
      if (cube.title !== id) throw new Error('TITLE does not match catalogue');
      if (cube.size !== 33) throw new Error('Expected a bundled 33-point LUT');
      const { metrics, gradients, patches } = measureCube(cube);
      const sha256 = createHash('sha256').update(text.replaceAll('\r\n', '\n')).digest('hex');
      profiles[id] = { size: cube.size, recipe: 'scripts/looks.mjs#' + id, sha256, ...metrics };
      samples[id] = { gradients, patches };
      cubes.push(cube);
    } catch (error) {
      throw new Error(id + ': ' + error.message, { cause: error });
    }
  }
  const pairs = [];
  for (const [i, a] of cubes.entries()) {
    for (const b of cubes.slice(i + 1)) {
      const { rms, peak } = similarity(a, b);
      pairs.push({ a: a.title, b: b.title, rms, peak });
      for (const [from, to] of [
        [a, b],
        [b, a],
      ]) {
        const profile = profiles[from.title];
        if (!profile.nearest || rms < profile.nearest.rms) profile.nearest = { id: to.title, rms };
      }
    }
  }
  const summary = {
    profiles: looks.length,
    clipping: looks.filter((id) => profiles[id].interiorHits > 0).length,
    reversing: looks.filter((id) => profiles[id].reversals > 0).length,
    grayFalls: looks.filter((id) => profiles[id].grayFalls > 0).length,
  };
  const baseline = { methodology: 'sdr-srgb-v1', rampOrder: Object.keys(ramps), summary, profiles };
  return JSON.parse(JSON.stringify({ baseline, pairs, samples, references }, rounded));
}

export function compareBaseline(current, expected) {
  const errors = [];
  for (const key of ['methodology', 'rampOrder', 'summary']) {
    if (!isDeepStrictEqual(current[key], expected[key]))
      errors.push('Baseline ' + key + ' changed');
  }
  for (const id of new Set([...Object.keys(current.profiles), ...Object.keys(expected.profiles)])) {
    const actual = current.profiles[id],
      prior = expected.profiles[id];
    if (!actual || !prior) {
      errors.push(id + (actual ? ': unreviewed profile' : ': missing profile'));
      continue;
    }
    for (const key of new Set([...Object.keys(actual), ...Object.keys(prior)])) {
      if (!isDeepStrictEqual(actual[key], prior[key]))
        errors.push(
          id +
            ' ' +
            key +
            ': expected ' +
            JSON.stringify(prior[key]) +
            ', received ' +
            JSON.stringify(actual[key]),
        );
    }
  }
  return errors;
}
