import test from 'node:test';
import assert from 'node:assert/strict';
import { checkRGB, decodeSRGB, grayscale } from '../scripts/color/color-space.mjs';
import { parseCube } from '../scripts/color/cube-parser.mjs';
import { sampleCube } from '../scripts/color/cube-sampler.mjs';
import { references } from '../scripts/color/reference-colors.mjs';
import { linearToLab, labToLinear, fromPolar, toPolar } from '../scripts/color/generator/oklab.mjs';
import { compressChroma, mapGamut } from '../scripts/color/generator/gamut-compression.mjs';
import { toneCurve } from '../scripts/color/generator/tone-curve.mjs';
import {
  hueAdjustments,
  skinWeight,
  chromaScale,
  splitTone,
} from '../scripts/color/generator/grading.mjs';
import { hues, recipe } from '../scripts/color/generator/recipe.mjs';
import { compile } from '../scripts/color/generator/pipeline.mjs';
import { fixtures } from '../scripts/color/generator/fixtures.mjs';
import { generate } from '../scripts/color/generator/cube-writer.mjs';
import { compare } from '../scripts/color/generator/comparison.mjs';

const base = { id: 'probe', name: 'Test probe', version: 1, family: 'test' };
const lab = (rgb) => linearToLab(rgb.map(decodeSRGB));
const close = (a, b, tol = 1e-12) => assert.ok(Math.abs(a - b) <= tol, a + ' vs ' + b);
const near = (a, b, tol) => a.forEach((v, i) => close(v, b[i], tol));

test('D65 OKLab matches primary references and inverts including neutral and off-axis samples', () => {
  near(linearToLab([1, 0, 0]), [0.62795536, 0.22486306, 0.1258463], 1e-7);
  near(linearToLab([0, 1, 0]), [0.86643961, -0.23388757, 0.17949848], 1e-7);
  near(linearToLab([0, 0, 1]), [0.45201372, -0.03245698, -0.31152815], 1e-7);
  for (const input of [...Object.values(references), ...grayscale(256)]) {
    const xyz = input.map(decodeSRGB);
    const value = linearToLab(xyz);
    near(labToLinear(value), xyz);
    near(fromPolar(toPolar(value)), value);
    if (input[0] === input[1] && input[1] === input[2]) near(value, [Math.cbrt(xyz[0]), 0, 0]);
  }
});

test('reject invalid metadata, domains and nested options before generation', () => {
  for (const patch of [
    { id: '../escape' },
    { version: 0 },
    { name: 'bad"label' },
    { input: 'HLG' },
    { input: 'Apple Log' },
    { tone: null },
    { tone: { lift: Infinity } },
    { tone: { contrast: 1.91 } },
    { split: { midtones: { width: 0 } } },
    { hue: { rotation: { gren: 1 } } },
    { gamut: { knee: 1 } },
    { skin: { minChroma: 0.1, maxChroma: 0.04 } },
    { monochrome: { enabled: 1 } },
    { monochrome: { red: 0, green: 0, blue: 0 } },
    { vibrance: 1 },
  ])
    assert.throws(() => compile({ ...base, ...patch }));
  assert.throws(() => generate(base, 32));
  assert.throws(() => compile(base)([0, NaN, 0.1]));
  assert.ok(Object.isFrozen(recipe(base).split.highlights));
});

test('tone halves meet with continuous slope and preserve separation at parameter extremes', () => {
  for (const contrast of [0.5, 1, 1.9])
    for (const pivot of [0.15, 0.55, 0.85])
      for (const softness of [0, 1]) {
        const { tone } = recipe({
          ...base,
          tone: {
            contrast,
            pivot,
            softness,
            rollOff: 1 - softness,
            toe: 0.9,
            shoulder: 0.9,
            lift: 0.2,
            blackPoint: 0.1,
            whitePoint: 0.85,
          },
        });
        const f = (x) => toneCurve(x, tone);
        close(f(0), 0.25);
        close(f(1), 0.85);
        const d = 1e-7;
        close((f(pivot) - f(pivot - d)) / d, (f(pivot + d) - f(pivot)) / d, 1e-5);
        for (let i = 1; i <= 2048; i++) assert.ok(f(i / 2048) > f((i - 1) / 2048));
      }
});

test('periodic controls meet at every anchor and wrap smoothly across red', () => {
  const { hue } = recipe({
    ...base,
    hue: {
      rotation: { red: 12, magenta: -9, blue: 21 },
      chroma: { red: 0.25, cyan: -0.9 },
      lightness: { purple: 0.03 },
    },
  });
  for (const h of [...Object.values(hues), 0, 360]) {
    near(hueAdjustments(h - 1e-7, hue), hueAdjustments(h + 1e-7, hue), 1e-6);
    near(hueAdjustments(h, hue), hueAdjustments(h - 360, hue));
  }
  near(hueAdjustments(29, hue), [12, 0.25, 0]);
  near(hueAdjustments(300, hue), [0, 0, 0.03]);
});

test('constant hue map has a tangent knee, preserves the inner gamut and handles extremes', () => {
  const compress = (c) => compressChroma(c, 0.25, 0.8);
  close(compress(0.18), 0.18);
  close((compress(0.2000001) - compress(0.2)) / 1e-7, 1, 3e-6);
  assert.ok(compress(0.5) < compress(1) && compress(1) < 0.25);
  near(mapGamut([0.5, 0.02, 40], 0.8).linear, labToLinear(fromPolar([0.5, 0.02, 40])));
  for (const L of [0, 1e-8, 0.1, 0.5, 0.72, 0.9, 0.99999999, 1]) {
    for (const c of [0, 0.03, 0.3, 1, 1e8, Number.MAX_VALUE]) {
      const result = mapGamut([L, c, 61], 0.8);
      checkRGB(result.linear);
      assert.ok(result.preClamp <= 1e-12);
      assert.equal(result.postClamp, 0);
      const [light, chroma, h] = toPolar(linearToLab(result.linear));
      if (chroma > 1e-6) close(h, 61, 1e-6);
      close(light, L - result.lightnessLoss);
    }
  }
  for (const input of [
    [-0.1, 0, 0],
    [0.5, NaN, 0],
    [0.9, -0.1, 0],
    [0.9, 0.2, Infinity],
  ])
    assert.throws(() => mapGamut(input, 0.8));
});

test('saturated sweeps stay continuous across the blue cusp and RGB face changes', () => {
  for (const L of [0.25, 0.45, 0.65, 0.89, 0.96]) {
    let prior;
    for (let i = 0; i <= 3600; i++) {
      const rgb = mapGamut([L, 0.4, i / 10], 0.82).linear;
      if (prior) near(rgb, prior, 0.02);
      prior = rgb;
    }
    near(prior, mapGamut([L, 0.4, 0], 0.82).linear);
  }
});

test('skin region attenuates creative edits and saturated colors resist positive vibrance', () => {
  const settings = {
    ...base,
    hue: { rotation: { red: 18, orange: 18 } },
    chroma: { global: 0.25 },
    split: { shadows: { hue: 208, strength: 0.02 } },
  };
  const raw = compile(settings),
    masked = compile({ ...settings, skin: { strength: 1 } });
  const mask = recipe({ ...base, skin: { strength: 1 } }).skin;
  assert.equal(skinWeight([0.6, 0, 48], mask), 0);
  assert.equal(skinWeight([0.6, 0.1, 240], mask), 0);
  assert.equal(skinWeight([0.05, 0.1, 48], mask), 0);
  for (const key of ['Light skin', 'Medium skin', 'Dark skin']) {
    const input = references[key],
      source = lab(input);
    const delta = (f) => Math.hypot(...lab(f(input).rgb).map((v, i) => v - source[i]));
    assert.ok(delta(masked) < delta(raw));
  }
  const { chroma } = recipe({ ...base, chroma: { global: 0.25, vibrance: 0.75, protection: 1 } });
  close(chromaScale([0.5, 0.3], chroma, 0, 1), 1);
  assert.ok(chromaScale([0.5, 0.08], chroma, 0, 1) > 1);
});

test('neutral protection, split controls and independently toned monochrome', () => {
  const split = { midtones: { hue: 90, strength: 0.04 } };
  const protect = compile({ ...base, split, hue: { lightness: { red: 0.08 } } });
  for (const rgb of grayscale(128)) near(protect(rgb).rgb, rgb);
  const tint = compile({ ...base, split, neutral: { tint: 1 } });
  assert.ok(lab(tint([0.5, 0.5, 0.5]).rgb)[2] > 0.01);
  const mono = { ...base, split, monochrome: { enabled: true, red: 0.8, green: 0.15, blue: 0.05 } };
  const gray = compile(mono);
  for (const input of Object.values(references)) {
    const [r, g, b] = gray(input).rgb;
    near([r, g], [b, b]);
  }
  assert.ok(gray([1, 0, 0]).rgb[0] > gray([0, 0, 1]).rgb[0]);
  assert.ok(
    lab(compile({ ...mono, monochrome: { enabled: true, toning: true } })([0.5, 0.5, 0.5]).rgb)[2] >
      0.01,
  );
  const options = recipe({
    ...base,
    split: { shadows: { strength: 0.01 }, highlights: { strength: 0.01 } },
  });
  assert.ok(splitTone([0.2, 0, 0], options.split, 1)[1] > 0);
  assert.ok(splitTone([0.9, 0, 0], options.split, 1)[1] > 0);
});

test('serialized 17, 33 and 65 point identities retain red-fastest order and all nodes', () => {
  for (const size of [17, 33, 65]) {
    const { text } = generate(base, size);
    assert.ok(text.length < 32000000);
    const cube = parseCube(text);
    assert.equal(cube.size, size);
    for (let i = 0; i < cube.data.length; i++) {
      const coordinate = Math.floor(i / (3 * size ** (i % 3))) % size;
      if (cube.data[i] !== coordinate / (size - 1))
        assert.fail('Incorrect identity coordinate ' + i);
    }
    near(sampleCube(cube, [0.11, 0.43, 0.89]), [0.11, 0.43, 0.89]);
  }
  assert.equal(generate(fixtures[2], 17).text, generate(fixtures[2], 17).text);
});

test('33³ serialized experimental fixtures have separated ramps, finite outputs and bounded reference errors', () => {
  assert.equal(new Set(fixtures.map((f) => f.id)).size, 8);
  for (const fixture of fixtures) {
    const { metrics: m, stats, interpolation: e, gradients, worstReversal } = compare(fixture);
    assert.equal(worstReversal !== null, m.reversals > 0);
    if (worstReversal) {
      assert.ok(worstReversal.drop > 0);
      assert.ok(worstReversal.end.every((v) => Number.isInteger(v) && v >= 0 && v <= 32));
    }
    assert.equal(stats.clamps, 0);
    assert.equal(stats.postClamp, 0);
    assert.equal(m.interiorHits, 0);
    assert.equal(m.grayFalls, 0);
    assert.equal(m.flatEdges, 0);
    assert.ok(m.shadowSeparation > 0 && m.highlightCompression < 1);
    assert.ok(Object.values(gradients).every((g) => g.longestFlat === 0));
    if (fixture.id === 'identity') close(e.max, 0);
    assert.ok(
      e.mean < 0.35 && e.p95 < 1.5 && e.max < 8,
      fixture.id + ' interpolation ' + JSON.stringify(e),
    );
  }
});
