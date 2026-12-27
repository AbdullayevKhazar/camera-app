import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCinema } from '../scripts/color/cinema/analysis.mjs';
import { sampleCube } from '../scripts/color/cube-sampler.mjs';
import { generate } from '../scripts/color/generator/cube-writer.mjs';
import { readBaseline } from '../scripts/color/validation.mjs';

const {
  profiles: [original, ...profiles],
  comparisons,
} = analyzeCinema();

test('Cinema 35 keeps a separate shipped reference and six distinct reproducible grades', () => {
  assert.equal(original.text, undefined);
  const baseline = readBaseline().profiles['Cinema 35'];
  for (const key of ['grayLevels', 'interiorHits', 'reversals', 'black', 'white'])
    assert.deepEqual(original.report.metrics[key], baseline[key]);
  assert.deepEqual(
    profiles.map((p) => p.id),
    ['cinema-35', 'cinema-teal', 'cinema-noir', 'cinema-gold', 'cinema-night', 'cinema-vintage'],
  );
  assert.equal(new Set(comparisons.map(({ a, b }) => [a, b].sort().join('/'))).size, 21);
  assert.ok(comparisons.every((pair) => pair.rms > 6));
  for (const { recipe, cube, text } of profiles) {
    assert.equal(recipe.input, 'sRGB');
    assert.equal(recipe.family, 'cinema');
    assert.equal(cube.size, 33);
    assert.equal(cube.title, recipe.name);
    assert.equal(generate(JSON.parse(JSON.stringify(recipe)), 33).text, text);
    assert.ok(cube.data.every((v) => v > 0 && v < 1));
  }
});

test('Cinema compresses gamut smoothly and preserves lattice and grayscale progression', () => {
  for (const { report: r } of profiles) {
    const { metrics: m, stats: s } = r;
    assert.ok(s.compressed > 0);
    for (const n of [
      s.preClamp,
      s.postClamp,
      s.clamps,
      m.hits,
      m.interiorHits,
      m.reversals,
      m.grayFalls,
      m.flatEdges,
    ])
      assert.equal(n, 0, r.name);
    assert.ok(m.shadowSeparation > 0.8 && 1 - m.highlightCompression > 0.8 && m.grayLevels >= 235);
    assert.ok(r.interpolation.p95 < 0.4 && r.interpolation.max < 1.6);
    assert.ok(r.maxHue < 4);
    for (const sweep of r.hueSweeps) {
      assert.equal(sweep.backwards, 0);
      assert.ok(Math.abs(sweep.total - 360) < 1e-8);
    }
  }
});

test('Cinema preserves saturated gradients including neon and warm boundaries', () => {
  for (const { report: r } of profiles) {
    assert.equal(Object.keys(r.gradients).length, 17);
    for (const [name, g] of Object.entries(r.gradients)) {
      assert.equal(g.falls, 0, r.name + ' ' + name);
      assert.equal(g.longestFlat, 0);
      assert.ok(g.interpolation.max < 2);
    }
    assert.ok(r.saturated.yellow.max < 2 && r.saturated.orange.max < 1);
  }
});

test('Cinema palettes separate neutral shadows, amber light and residual Noir chroma', () => {
  const [film, teal, noir, gold, night, vintage] = profiles;
  const gray = (profile, x) => sampleCube(profile.cube, [x, x, x]);
  const [red, green, blue] = gray(teal, 0.2);
  assert.ok(Math.min(green, blue) - red > 0.02);
  assert.ok(gray(night, 0.2)[2] - gray(night, 0.2)[1] > 0.015);
  assert.ok(gray(gold, 0.6)[0] - gray(gold, 0.6)[2] > 0.035);
  assert.ok(gray(gold, 0.8)[0] > gray(gold, 0.8)[2]);
  assert.ok(film.report.maxHue < 1);
  assert.ok(noir.report.hue.every((patch) => patch.chroma < -60 && patch.chroma > -80));
  assert.ok(noir.report.metrics.contrast > film.report.metrics.contrast);
  assert.ok(vintage.report.metrics.black[0] > film.report.metrics.black[0]);
});
