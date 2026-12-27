import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, measure } from '../scripts/color/audit/measure.mjs';
import { identityCube } from '../scripts/color/cube-sampler.mjs';

test('the common audit measures an identity cube without introducing gamma or ordering errors', () => {
  const result = measure(identityCube(33), (rgb) => ({ rgb }), false);
  assert.equal(result.metrics.reversals, 0);
  assert.equal(result.metrics.grayLevels, 256);
  assert.equal(result.flatRuns, 0);
  assert.equal(result.rampFalls, 0);
  assert.ok(result.interpolation.mean < 1e-10 && result.interpolation.max < 1e-10);
  assert.ok(result.neutralShift < 1e-10);
  assert.ok(result.stress.every((p) => p.delta < 1e-10));
});

test('the similarity screen distinguishes identical tables, small differences and strong changes', () => {
  function solid(id, value) {
    const cube = identityCube(33);
    cube.data.fill(value);
    return { id, cube, stress: [{ output: [value, value, value] }] };
  }
  const pairs = compare([solid('a', 0.5), solid('b', 0.5), solid('c', 0.51), solid('d', 1)]);
  assert.equal(pairs.length, 6);
  assert.equal(pairs.filter((p) => p.flag === 'identical').length, 1);
  assert.equal(pairs.filter((p) => p.flag === 'near').length, 2);
  const near = pairs.find((p) => p.flag === 'near');
  assert.ok(Math.abs(near.rms - 2.55) < 1e-8);
  assert.ok(Math.abs(near.mean - near.p95) < 1e-8);
  assert.equal(pairs.filter((p) => !p.flag).length, 3);
});
