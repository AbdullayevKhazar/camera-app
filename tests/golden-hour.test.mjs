import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeGoldenHour, compareWarm } from '../scripts/color/golden-hour/analysis.mjs';
import { generate } from '../scripts/color/generator/cube-writer.mjs';
import { sampleCube } from '../scripts/color/cube-sampler.mjs';
import { decodeSRGB } from '../scripts/color/color-space.mjs';
import { linearToLab, toPolar } from '../scripts/color/generator/oklab.mjs';

const profiles = analyzeGoldenHour();

test('Golden Hour emits six repeatable encoded 33³ cubes with separated tones', () => {
  assert.deepEqual(
    profiles.map((p) => p.id),
    ['golden-hour', 'honey', 'summer-98', 'amalfi', 'sunset-glow', 'desert-gold'],
  );
  for (const { recipe, cube, text, report } of profiles) {
    assert.equal(generate(JSON.parse(JSON.stringify(recipe)), 33).text, text);
    assert.equal(recipe.input, 'sRGB');
    assert.equal(cube.title, recipe.name);
    assert.equal(cube.size, 33);
    assert.deepEqual(cube.min, [0, 0, 0]);
    assert.deepEqual(cube.max, [1, 1, 1]);
    assert.ok(cube.data.every((v) => v > 0 && v < 1));
    const { metrics: m, stats: s } = report;
    for (const x of [
      m.hits,
      m.interiorPercent,
      m.flatEdges,
      m.reversals,
      m.grayFalls,
      s.clamps,
      s.preClamp,
      s.postClamp,
    ])
      assert.equal(x, 0);
    assert.ok(m.shadowSeparation > 0.8 && 1 - m.highlightCompression > 0.8 && m.grayLevels >= 235);
    assert.ok(s.compressed > 0 && s.maxLightnessLoss < 0.025);
  }
});

test('Golden Hour preserves neutral whites, skin undertones and continuous hue sweeps', () => {
  for (const { report: r } of profiles) {
    assert.ok(r.neutrals.whiteSpread < 1 && r.neutrals.peakSpread < 12);
    assert.equal(r.skin.length, 9);
    for (const patch of r.skin) assert.ok(Math.abs(patch.hue) < 3 && Math.abs(patch.chroma) < 10);
    for (let i = 0; i < 9; i += 3) {
      const [base, warm, cool] = r.skin.slice(i, i + 3).map((p) => p.output);
      assert.ok(warm[0] > base[0] && base[0] > cool[0] && warm[2] < base[2] && base[2] < cool[2]);
    }
    for (const sweep of r.hueSweeps) {
      assert.equal(sweep.backwards, 0);
      assert.ok(Math.abs(sweep.total - 360) < 1e-8 && sweep.maxStep < 0.5);
    }
  }
});

test('Golden Hour limits off-grid error including yellow and orange near the red face', () => {
  for (const { report: r } of profiles) {
    assert.ok(r.interpolation.p95 < 0.5 && r.interpolation.max < 3);
    const { orange, yellow } = r.saturated;
    assert.equal(orange.samples, 3360);
    assert.equal(yellow.samples, 6160);
    assert.ok(orange.max < 0.6 && yellow.p95 < 1 && yellow.max < 2.5);
    assert.equal(Object.keys(r.gradients).length, 8);
    for (const g of Object.values(r.gradients)) {
      assert.equal(g.falls, 0);
      assert.equal(g.longestFlat, 0);
      assert.ok(g.interpolation.max < 2);
    }
  }
});

test('Golden Hour grades separate by palette as well as by tone', () => {
  const [gold, honey, summer, amalfi, sunset, desert] = profiles;
  const color = (p, rgb) => toPolar(linearToLab(sampleCube(p.cube, rgb).map(decodeSRGB)));
  const water = [0.32, 0.7, 0.75],
    leaf = [0.57, 0.65, 0.3],
    clay = [0.78, 0.4, 0.25];
  assert.ok(gold.report.metrics.contrast > honey.report.metrics.contrast);
  assert.ok(summer.report.metrics.black[0] > gold.report.metrics.black[0]);
  assert.ok(color(summer, leaf)[1] > color(honey, leaf)[1]);
  assert.ok(color(amalfi, water)[1] > color(summer, water)[1]);
  assert.ok(color(sunset, clay)[2] < color(gold, clay)[2] - 8);
  assert.ok(color(desert, leaf)[2] < color(summer, leaf)[2] - 12);
  assert.ok(desert.report.metrics.contrast > gold.report.metrics.contrast);
  const comparisons = compareWarm(profiles, []);
  assert.equal(comparisons.filter((p) => !p.b.startsWith('Production ')).length, 15);
  assert.ok(comparisons.every((p) => p.rms > 7));
});
