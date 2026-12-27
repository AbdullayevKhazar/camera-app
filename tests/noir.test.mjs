import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeNoir, compareCatalogue } from '../scripts/color/noir/analysis.mjs';
import { readBaseline } from '../scripts/color/validation.mjs';
import { generate } from '../scripts/color/generator/cube-writer.mjs';
import { sampleCube } from '../scripts/color/cube-sampler.mjs';
import { encodedLuma } from '../scripts/color/color-space.mjs';

const profiles = analyzeNoir();
const [production, mist, ...grades] = profiles;

test('Noir keeps the two shipped references separate from six deterministic linear-light mixers', () => {
  for (const [reference, name] of [
    [production, 'Noir'],
    [mist, 'Silver Mist'],
  ]) {
    const baseline = readBaseline().profiles[name];
    assert.equal(reference.text, undefined);
    for (const key of ['interiorHits', 'reversals', 'grayLevels', 'black', 'white'])
      assert.deepEqual(reference.report.metrics[key], baseline[key]);
  }
  assert.deepEqual(
    grades.map((p) => p.id),
    ['noir-classic', 'noir-contrast', 'noir-portrait', 'noir-silver', 'noir-street', 'noir-1975'],
  );
  const mixes = new Set();
  for (const { recipe, cube, text } of grades) {
    const { enabled, red, green, blue } = recipe.monochrome;
    assert.ok(enabled && Math.min(red, green, blue) > 0);
    assert.ok(Math.abs(red + green + blue - 1) < 1e-12);
    mixes.add([red, green, blue].join('/'));
    assert.equal(recipe.input, 'sRGB');
    assert.equal(cube.size, 33);
    assert.equal(cube.title, recipe.name);
    assert.equal(generate(JSON.parse(JSON.stringify(recipe)), 33).text, text);
  }
  assert.equal(mixes.size, 6);
});

test('neutral outputs match to one serialization unit and only 1975 warms midtones', () => {
  for (const {
    id,
    recipe,
    cube,
    report: { monochrome: m },
  } of grades) {
    assert.equal(recipe.monochrome.toning, id === 'noir-1975');
    assert.ok(cube.data.every((x) => x > 0 && x < 1));
    if (id === 'noir-1975') {
      const [r, g, b] = sampleCube(cube, [0.5, 0.5, 0.5]);
      assert.ok(r > g && g > b && m.maxSpread * 255 < 2);
      for (const x of [0, 1]) assert.equal(new Set(sampleCube(cube, [x, x, x])).size, 1);
    } else {
      assert.ok(m.maxSpread <= 1e-9 && m.graySpread <= 1e-9);
    }
  }
});

test('Noir preserves tone separation, saturated gradients and interpolation accuracy', () => {
  for (const { report: r } of grades) {
    const { metrics: m, stats: s, monochrome: mono } = r;
    for (const value of [
      s.clamps,
      s.preClamp,
      s.postClamp,
      m.interiorHits,
      m.hits,
      m.reversals,
      m.flatEdges,
      m.grayFalls,
    ])
      assert.equal(value, 0, r.name);
    assert.ok(m.grayLevels >= 235 && m.shadowSeparation > 0.8 && 1 - m.highlightCompression > 0.8);
    assert.ok(mono.minSkinGap > 30 && mono.hueMaxStep < 1.05);
    assert.deepEqual(Object.keys(mono.saturated), [
      'Red',
      'Orange',
      'Yellow',
      'Green',
      'Cyan',
      'Blue',
      'Purple',
      'Magenta',
    ]);
    assert.ok(r.interpolation.p95 < 0.1 && r.interpolation.max < 0.2);
    assert.equal(Object.keys(r.gradients).length, 13);
    for (const ramp of Object.values(r.gradients)) {
      assert.equal(ramp.falls, 0);
      assert.equal(ramp.longestFlat, 0);
      assert.ok(ramp.interpolation.max < 2);
    }
  }
});

test('Noir grades separate warm skin, blue skies, white levels and shadow treatment', () => {
  const [classic, contrast, portrait, silver, street, vintage] = grades.map((p) => p.report);
  const color = (p, name) => p.monochrome.saturated[name].code;
  assert.ok(contrast.metrics.contrast > classic.metrics.contrast + 0.08);
  assert.ok(portrait.skin[3].code > classic.skin[3].code);
  for (const key of ['Red', 'Orange']) assert.ok(color(portrait, key) > color(classic, key) + 15);
  assert.ok(color(street, 'Blue') < color(classic, 'Blue') - 40);
  assert.ok(color(silver, 'Blue') > color(classic, 'Blue') + 40);
  assert.ok(encodedLuma(silver.metrics.white) > encodedLuma(classic.metrics.white));
  assert.ok(vintage.metrics.black[0] > classic.metrics.black[0]);
});

test('catalogue review counts only unique experimental pairs and retains close profiles', () => {
  const { comparisons, redundancy } = compareCatalogue(profiles);
  assert.equal(redundancy.profiles, 6);
  assert.equal(redundancy.pairs, 15);
  assert.equal(comparisons.length, 27);
  assert.deepEqual(redundancy.flagged, []);
  const same = { ...grades[0], id: 'duplicate-probe' };
  const review = compareCatalogue([...profiles, same]);
  assert.equal(review.redundancy.pairs, 21);
  assert.deepEqual(review.redundancy.flagged, [{ a: grades[0].id, b: same.id, rms: 0, peak: 0 }]);
});
