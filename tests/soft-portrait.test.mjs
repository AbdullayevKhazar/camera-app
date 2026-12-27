import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzePortraits } from '../scripts/color/portrait/analysis.mjs';
import { candidates } from '../scripts/color/portrait/recipes.mjs';
import { richPortraits } from '../scripts/color/portrait/rich-recipes.mjs';
import { previewCube, renderPixels } from '../scripts/color/portrait/studio-engine.mjs';
import { compile } from '../scripts/color/generator/pipeline.mjs';
import { parseCube } from '../scripts/color/cube-parser.mjs';
import { generate } from '../scripts/color/generator/cube-writer.mjs';
import { fixtures } from '../scripts/color/generator/fixtures.mjs';
import { interpolation } from '../scripts/color/generator/comparison.mjs';
import { readBaseline } from '../scripts/color/validation.mjs';
import { applyIntensity, sampleCube } from '../scripts/color/cube-sampler.mjs';
import { relativeLuminance } from '../scripts/color/color-space.mjs';

const [production, fixture, ...all] = analyzePortraits();
const profiles = all.slice(0, 3);
const rich = all.slice(3);

test('D–F increase contrast and retain shadow, highlight and skin separation', () => {
  assert.equal(new Set(all.map((p) => p.text)).size, 6);
  for (const [i, { recipe, cube, text, report: r }] of rich.entries()) {
    assert.deepEqual(recipe, richPortraits[i]);
    assert.equal(generate(recipe, 33).text, text);
    assert.equal(cube.size, 33);
    assert.ok(cube.data.every((v) => Number.isFinite(v) && v >= 0 && v <= 1));
    const m = r.metrics;
    const prior = profiles[i].report.metrics;
    assert.ok(m.contrast > prior.contrast && m.black[0] < prior.black[0]);
    assert.ok(m.shadowSeparation > 0.8 && 1 - m.highlightCompression > 0.8);
    assert.ok(m.grayLevels >= 235);
    for (const value of [
      m.grayFalls,
      m.interiorHits,
      m.reversals,
      m.flatEdges,
      r.stats.clamps,
      r.stats.preClamp,
      r.stats.postClamp,
    ])
      assert.equal(value, 0);
    assert.ok(r.stats.maxLightnessLoss < 0.02);
    assert.ok(r.interpolation.p95 < 0.5 && r.interpolation.max < 3);
    assert.equal(r.skin.length, 9);
    assert.ok(r.skin.every((p) => Math.abs(p.hue) < 3 && Math.abs(p.chroma) < 12));
  }
  const [d, e, f] = rich.map(({ report }) =>
    Object.fromEntries(report.hue.map((p) => [p.name, p.chroma])),
  );
  assert.ok(e.Red > d.Red && e.Orange > d.Orange && e.Orange > 0);
  assert.ok(f.Green > d.Green && f.Blue > d.Blue && d.Green > 0 && d.Blue > 0);
});

test('intensity blends encoded SDR once and rejects invalid values', () => {
  const [config] = richPortraits;
  const input = [0.142, 0.517, 0.824];
  const full = compile(config)(input).rgb;
  for (const intensity of [0, 0.67, 1]) {
    const expected = full.map((v, i) => input[i] + intensity * (v - input[i]));
    const result = compile({ ...config, intensity })(input).rgb;
    assert.ok(result.every((v, i) => Math.abs(v - expected[i]) < 1e-14));
  }
  for (const intensity of [-0.01, 1.01, null, '50']) {
    assert.throws(() => compile({ ...config, intensity }), /intensity/);
  }
});

test('settled preview reproduces exported JSON and reference intensity rounds only once', () => {
  const config = JSON.parse(JSON.stringify(rich[1].recipe));
  Object.assign(config.tone, { contrast: 1.28, lift: 0.024, toe: 0.175, shoulder: 0.29 });
  Object.assign(config.chroma, { global: 0.115, vibrance: 0.185 });
  config.split.midtones.strength = 0.014;
  config.intensity = 0.67;
  const offline = parseCube(generate(JSON.parse(JSON.stringify(config)), 33).text);
  const preview = previewCube(config);
  assert.deepEqual(preview.data, offline.data);
  const colors = Array.from({ length: 256 }, (_, i) => [i, (i * 61) % 256, (i * 13) % 256]);
  for (const [cube, mix] of [
    [preview, 1],
    [production.cube, 0.5],
  ]) {
    const pixels = Uint8ClampedArray.from(colors.flatMap((rgb) => [...rgb, 255]));
    const expected = colors.flatMap((rgb) => [
      ...applyIntensity(
        mix === 1 ? offline : production.cube,
        rgb.map((v) => v / 255),
        mix,
      ).map((v) => Math.round(v * 255)),
      255,
    ]);
    assert.deepEqual([...renderPixels(pixels, cube, mix)], expected);
  }
});

test('Soft Portrait uses the shipped reference and the 05.3 sampling protocol', () => {
  assert.equal(production.text, undefined);
  assert.equal(fixture.text, undefined);
  const baseline = readBaseline().profiles['Soft Portrait'];
  for (const key of ['grayLevels', 'interiorHits', 'reversals', 'black', 'white'])
    assert.deepEqual(production.report.metrics[key], baseline[key]);
  assert.ok(production.report.interpolation.max < 0.021);
  const previous = fixtures.find((f) => f.id === 'soft-portrait');
  assert.deepEqual(fixture.report.interpolation, interpolation(previous, fixture.cube));
  assert.equal(fixture.report.edges.length, 418);
  const strong = fixture.report.edges.filter((edge) => edge.drop >= 0.001);
  assert.equal(strong.length, 10);
  for (const { axis, start, end } of strong) {
    assert.equal(axis, 'B');
    assert.equal(end.xyz[2], 32);
    assert.ok(end.lightnessLoss > start.lightnessLoss);
  }
});

test('three distinct, reproducible Soft Portrait cubes preserve the unit domain and tone separation', () => {
  assert.equal(new Set(profiles.map((p) => p.text)).size, 3);
  for (const [i, { id, cube, text, report: r }] of profiles.entries()) {
    assert.equal(id, candidates[i].id);
    assert.equal(generate(candidates[i], 33).text, text);
    assert.equal(cube.size, 33);
    assert.equal(cube.title, candidates[i].name);
    assert.equal(cube.data.length, 3 * 33 ** 3);
    assert.ok(cube.data.every((x) => Number.isFinite(x) && x >= 0 && x <= 1));
    assert.equal(r.stats.clamps, 0);
    assert.equal(r.stats.preClamp, 0);
    assert.equal(r.stats.postClamp, 0);
    assert.ok(r.stats.maxLightnessLoss < 0.01);
    const m = r.metrics;
    assert.equal(m.interiorHits, 0);
    assert.equal(m.grayFalls, 0);
    assert.equal(m.flatEdges, 0);
    assert.equal(Math.max(...m.longestFlat), 0);
    assert.equal(m.reversals, 0);
    assert.equal(r.maxDrop, 0);
    assert.ok(m.shadowSeparation > 1 && 1 - m.highlightCompression > 0.85);
    assert.ok(m.grayLevels >= 235);
    let last = -1;
    for (let k = 0; k <= 1024; k++) {
      const x = k / 1024;
      const y = relativeLuminance(sampleCube(cube, [x, x, x]));
      assert.ok(y > last);
      last = y;
    }
    assert.ok(
      r.interpolation.mean < 0.1 && r.interpolation.p95 < 0.25 && r.interpolation.max < 1.5,
    );
  }
});

test('synthetic undertones remain distinct while environmental chroma is restrained', () => {
  const [natural, cream, editorial] = profiles.map((p) => p.report);
  assert.ok(natural.maxHue < 0.5);
  assert.ok(natural.skin.every((p) => Math.abs(p.chroma) < 1.5));
  assert.ok(cream.metrics.black[0] > natural.metrics.black[0]);
  assert.ok(cream.metrics.contrast < natural.metrics.contrast);
  assert.ok(editorial.metrics.contrast > natural.metrics.contrast);
  for (const { report: r } of profiles) {
    assert.equal(r.skin.length, 9);
    assert.ok(r.skin.every((p) => Math.abs(p.hue) < 3 && Math.abs(p.chroma) < 10));
    for (let i = 0; i < 9; i += 3) {
      const [base, warm, cool] = r.skin.slice(i, i + 3);
      assert.ok(warm.output[0] > base.output[0] && base.output[0] > cool.output[0]);
      assert.ok(cool.output[2] > base.output[2] && base.output[2] > warm.output[2]);
      if (i > 0)
        assert.ok(relativeLuminance(base.output) > relativeLuminance(r.skin[i - 3].output));
    }
    for (const p of r.hue) {
      if (['Red', 'Orange'].includes(p.name))
        assert.ok(Math.abs(p.hue) < 2 && Math.abs(p.chroma) < 8);
      if (['Green', 'Cyan', 'Blue'].includes(p.name)) assert.ok(p.chroma < -15);
    }
  }
});
