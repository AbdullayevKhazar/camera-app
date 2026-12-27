import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeChrome } from '../scripts/color/chrome/analysis.mjs';
import { generate } from '../scripts/color/generator/cube-writer.mjs';
import { readBaseline } from '../scripts/color/validation.mjs';

const {
  profiles: [original, ...profiles],
  comparisons,
} = analyzeChrome();

test('production Chrome matches the reviewed lattice and its worst drop is at a clipped green face', () => {
  const { metrics, edges } = original.report;
  const baseline = readBaseline().profiles.Chrome;
  for (const key of [
    'interiorHits',
    'interiorHitsRGB',
    'reversalsRGB',
    'flatEdges',
    'grayFalls',
    'grayLevels',
  ])
    assert.deepEqual(metrics[key], baseline[key]);
  assert.equal(metrics.interiorPercent.toFixed(2), '40.29');
  assert.equal(edges[0].axis, 'G');
  assert.equal(edges[0].start.rgb[1], 1);
  assert.equal(edges[0].end.rgb[1], 1);
  assert.ok(edges[0].drop > 0.007);
  assert.equal(original.text, undefined);
});

test('six independent Chrome recipes reproduce their 33³ SDR output without endpoint hits or reversals', () => {
  assert.deepEqual(
    profiles.map((p) => p.id),
    [
      'chrome-classic',
      'chrome-vivid',
      'chrome-deep',
      'chrome-street',
      'chrome-pacific',
      'chrome-editorial',
    ],
  );
  for (const { cube, recipe, text, report } of profiles) {
    assert.equal(recipe.input, 'sRGB');
    assert.equal(cube.size, 33);
    assert.equal(cube.title, recipe.name);
    assert.deepEqual(cube.min, [0, 0, 0]);
    assert.deepEqual(cube.max, [1, 1, 1]);
    assert.equal(generate(JSON.parse(JSON.stringify(recipe)), 33).text, text);
    assert.ok(cube.data.every((x) => x > 0 && x < 1));
    const { stats, metrics: m } = report;
    assert.ok(stats.compressed > 0);
    for (const n of [
      stats.clamps,
      stats.preClamp,
      stats.postClamp,
      m.interiorHits,
      m.hits,
      m.grayFalls,
      m.flatEdges,
      m.reversals,
    ])
      assert.equal(n, 0);
    assert.ok(m.shadowSeparation > 0.8 && 1 - m.highlightCompression > 0.8 && m.grayLevels >= 235);
  }
});

test('Chrome preserves saturated ramps and limits off-grid errors and skin displacement', () => {
  for (const { report: r } of profiles) {
    assert.equal(Object.keys(r.gradients).length, 17);
    for (const ramp of Object.values(r.gradients)) {
      assert.equal(ramp.falls, 0);
      assert.equal(ramp.longestFlat, 0);
      assert.ok(ramp.interpolation.max < 2.2);
    }
    assert.ok(r.interpolation.p95 < 0.5 && r.interpolation.max < 2.55);
    assert.ok(
      r.gradients.yellow.interpolation.max < original.report.gradients.yellow.interpolation.max,
    );
    assert.ok(r.distribution.midtoneGainPercent > 0);
    assert.ok(
      r.saturated.yellow.p95 < 1 && r.saturated.yellow.max < 2 && r.saturated.orange.max < 1,
    );
    assert.equal(r.skin.length, 9);
    assert.ok(r.skin.every((p) => Math.abs(p.hue) < 1 && Math.abs(p.chroma) < 5));
    assert.ok(r.neutrals.whiteSpread < 0.1);
    for (const sweep of r.hueSweeps) {
      assert.equal(sweep.backwards, 0);
      assert.ok(sweep.maxStep < 0.4 && Math.abs(sweep.total - 360) < 1e-8);
    }
  }
});

test('Chrome compares all 21 pairs and distinguishes contrast, foliage, water and fabric treatments', () => {
  assert.equal(comparisons.length, 21);
  assert.equal(new Set(comparisons.map((p) => [p.a, p.b].sort().join('/'))).size, 21);
  assert.equal(comparisons.filter((p) => p.a === original.id).length, 6);
  assert.ok(comparisons.every((p) => p.rms > 6));
  const [classic, vivid, deep, street, pacific, editorial] = profiles.map((p) => p.report);
  const patch = (p, name) => p.hue.find((x) => x.name === name);
  assert.ok(vivid.distribution.midtoneGainPercent > classic.distribution.midtoneGainPercent);
  assert.ok(patch(vivid, 'Green').chroma > patch(street, 'Green').chroma + 15);
  assert.ok(patch(vivid, 'Orange').hue - patch(vivid, 'Red').hue > 5);
  assert.ok(
    deep.metrics.contrast > classic.metrics.contrast &&
      deep.metrics.shadowSeparation < pacific.metrics.shadowSeparation,
  );
  assert.ok(patch(pacific, 'Cyan').hue < 0 && patch(pacific, 'Blue').hue > 0);
  assert.ok(patch(editorial, 'Magenta').chroma > patch(editorial, 'Red').chroma + 5);
});
