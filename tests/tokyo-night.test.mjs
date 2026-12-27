import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeTokyoNight } from '../scripts/color/tokyo-night/analysis.mjs';
import { cinema } from '../scripts/color/cinema/recipes.mjs';
import { chrome } from '../scripts/color/chrome/recipes.mjs';
import { generate } from '../scripts/color/generator/cube-writer.mjs';
import { parseCube } from '../scripts/color/cube-parser.mjs';
import { sampleCube } from '../scripts/color/cube-sampler.mjs';
import { readBaseline } from '../scripts/color/validation.mjs';

const peers = [...cinema, ...chrome]
  .filter(({ id }) => ['cinema-night', 'cinema-teal', 'chrome-street'].includes(id))
  .map((config) => ({ id: config.id, cube: parseCube(generate(config).text) }));
const {
  profiles: [original, ...grades],
  comparisons,
} = analyzeTokyoNight(peers);

test('Tokyo Night retains the shipped reference and generates six independent SDR cubes', () => {
  const baseline = readBaseline().profiles['Tokyo Night'];
  assert.equal(original.text, undefined);
  for (const key of ['interiorHits', 'reversals', 'black', 'white'])
    assert.deepEqual(original.report.metrics[key], baseline[key]);
  assert.deepEqual(
    grades.map((p) => p.id),
    ['tokyo-night', 'cyberpunk', 'shibuya', 'midnight-blue', 'rainy-tokyo', 'neon-rouge'],
  );
  for (const { recipe, cube, text } of grades) {
    assert.equal(recipe.family, 'tokyo-night');
    assert.equal(recipe.input, 'sRGB');
    assert.equal(cube.size, 33);
    assert.equal(cube.title, recipe.name);
    assert.equal(generate(JSON.parse(JSON.stringify(recipe)), 33).text, text);
    assert.ok(cube.data.every((v) => v > 0 && v < 1));
  }
});

test('night grades preserve shadows and highlights without clipping or axis reversals', () => {
  for (const { report: r } of grades) {
    const { metrics: m, stats: s } = r;
    assert.ok(s.compressed > 0);
    for (const n of [
      s.clamps,
      s.preClamp,
      s.postClamp,
      m.hits,
      m.interiorHits,
      m.flatEdges,
      m.grayFalls,
      m.reversals,
    ])
      assert.equal(n, 0, r.name);
    assert.ok(m.shadowSeparation > 0.8 && 1 - m.highlightCompression > 0.8 && m.grayLevels >= 235);
    assert.equal(r.shadowGain.samples, 120);
    assert.ok(r.shadowGain.mean < 1.05 && r.shadowGain.max < 1.15);
    assert.ok(r.maxHue < 4);
    assert.equal(r.mixedLight.length, 9);
    assert.ok(
      r.mixedLight.every((p) => p.chromaDistance < 0.03 && p.output.every((v) => v > 0 && v < 1)),
    );
  }
});

test('night ramps and saturated lights retain smooth transitions and bounded sampling errors', () => {
  for (const { report: r } of grades) {
    assert.equal(Object.keys(r.gradients).length, 20);
    for (const [name, g] of Object.entries(r.gradients)) {
      assert.equal(g.falls, 0, r.name + ' ' + name);
      assert.equal(g.longestFlat, 0);
      assert.ok(g.interpolation.max < 2.5);
    }
    assert.ok(r.interpolation.p95 < 0.5 && r.interpolation.max < 2.1);
    assert.ok(r.saturated.yellow.max < 1.5 && r.saturated.orange.max < 1);
    for (const sweep of r.hueSweeps) {
      assert.equal(sweep.backwards, 0);
      assert.ok(Math.abs(sweep.total - 360) < 1e-8);
    }
  }
});

test('night palettes separate from one another, production, Cinema and Chrome Street', () => {
  assert.equal(comparisons.length, 15 + 6 * 4);
  assert.equal(
    new Set(comparisons.map(({ a, b }) => [a, b].sort().join('/'))).size,
    comparisons.length,
  );
  assert.ok(comparisons.every((pair) => pair.rms > 6));
  const [tokyo, cyber, shibuya, midnight, rain, rouge] = grades;
  const gray = (p, x) => sampleCube(p.cube, [x, x, x]);
  const patch = (p, name) => p.report.hue.find((h) => h.name === name).chroma;
  assert.ok(gray(tokyo, 0.2)[2] - gray(tokyo, 0.2)[0] > 0.03);
  assert.ok(patch(cyber, 'Magenta') > 10 && patch(cyber, 'Cyan') > 0);
  assert.ok(patch(shibuya, 'Red') > 10 && shibuya.report.neutrals.whiteSpread < 0.1);
  assert.ok(gray(midnight, 0.46)[2] - gray(midnight, 0.46)[0] > 0.03);
  assert.ok(gray(rain, 0.2)[1] - gray(rain, 0.2)[0] > 0.025);
  assert.ok(gray(rouge, 0.2)[0] - gray(rouge, 0.2)[1] > 0.015 && patch(rouge, 'Red') > 8);
});
