import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { parseCube } from '../cube-parser.mjs';
import { sampleCube } from '../cube-sampler.mjs';
import { measureCube } from '../color-metrics.mjs';
import { relativeLuminance, encodedLuma, decodeSRGB } from '../color-space.mjs';
import { references } from '../reference-colors.mjs';
import { linearToLab, toPolar } from '../generator/oklab.mjs';
import { generate } from '../generator/cube-writer.mjs';
import { compile } from '../generator/pipeline.mjs';
import { fixtures } from '../generator/fixtures.mjs';
import { candidates } from './recipes.mjs';
import { richPortraits } from './rich-recipes.mjs';

const fixture = fixtures.find((f) => f.id === 'soft-portrait');
const skinNames = [
  'Dark skin',
  'Warm dark skin',
  'Cool dark skin',
  'Medium skin',
  'Warm medium skin',
  'Cool medium skin',
  'Light skin',
  'Warm light skin',
  'Cool light skin',
];
const colors = ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Magenta'];
const lch = (rgb) => toPolar(linearToLab(rgb.map(decodeSRGB)));
const mean = (values) => values.reduce((s, x) => s + x, 0) / values.length;

// Independent evaluation of scripts/looks.mjs:12,35-50. Never import that
// script because its top level overwrites production resources.
function production(input, [contrast, saturation, warmth, teal, lift]) {
  const y = encodedLuma(input);
  const t = y + 4 * (contrast - 1) * y * (1 - y) * (y - 0.5);
  const w = warmth * y * (1 - y) * 2,
    h = teal * (1 - y) ** 2;
  const bias = [w - h, 0.26 * w + 0.44 * h, 0.62 * h - w];
  const raw = input.map((x, i) => lift + (1 - lift) * (t + (x - y) * saturation) + bias[i]);
  return {
    rgb: raw.map((v) => Math.max(0, Math.min(1, v))),
    clipped: raw.some((x) => x < 0 || x > 1),
  };
}

export function analyzeProduction(title, parameters, id, name) {
  const original = new URL('../../../modules/frame/ios/Looks/' + title + '.cube', import.meta.url);
  const cube = parseCube(readFileSync(original, 'utf8'));
  const direct = (input) => production(input, parameters);
  let clamps = 0;
  for (let i = 0; i < 33 ** 3; i++) {
    const { rgb, clipped } = direct([
      (i % 33) / 32,
      (Math.floor(i / 33) % 33) / 32,
      Math.floor(i / 1089) / 32,
    ]);
    if (rgb.some((x, c) => Math.abs(x - cube.data[3 * i + c]) > 5.00001e-6))
      throw new Error(title + ' no longer matches the reference formula');
    if (clipped) clamps++;
  }
  return inspectProfile({
    id,
    name,
    cube,
    direct,
    stats: { clamps, maxLightnessLoss: null },
  });
}

function displacement(name, patches) {
  const input = references[name],
    output = patches[name];
  const [L, c, h] = lch(input),
    [nextL, nextC, nextH] = lch(output);
  return {
    name,
    input,
    output,
    hue: ((nextH - h + 540) % 360) - 180,
    chroma: 100 * (nextC / c - 1),
    lightness: nextL - L,
  };
}

// Same 4096 midpoint-offset LCG triples and infinity norm as Phase 05.3,
// with the legacy transform and modern transforms run on the exact same inputs.
export function interpolation(cube, direct) {
  let seed = 0x503;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) + 0.5) / 2 ** 32;
  let worst;
  const errors = Array.from({ length: 4096 }, () => {
    const input = [random(), random(), random()];
    const expected = direct(input).rgb,
      sampled = sampleCube(cube, input);
    const error = 255 * Math.max(...expected.map((v, c) => Math.abs(v - sampled[c])));
    if (!worst || error > worst.error) worst = { input, expected, sampled, error };
    return error;
  }).sort((a, b) => a - b);
  return {
    mean: mean(errors),
    p95: errors[Math.ceil(0.95 * errors.length) - 1],
    max: worst.error,
    worst,
  };
}

function inspectEdges(cube, direct) {
  const edges = [];
  const strides = [1, 33, 1089],
    y = new Float64Array(33 ** 3);
  const endpoint = (i) => {
    const xyz = strides.map((s) => Math.floor(i / s) % 33);
    const { compressed, lightnessLoss } = direct(xyz.map((x) => x / 32));
    return {
      xyz,
      rgb: Array.from(cube.data.slice(3 * i, 3 * i + 3)),
      y: y[i],
      compressed,
      lightnessLoss,
    };
  };
  for (let i = 0; i < y.length; i++) {
    y[i] = relativeLuminance(cube.data.subarray(i * 3, i * 3 + 3));
    for (const [axis, s] of strides.entries()) {
      if (Math.floor(i / s) % 33 === 0) continue;
      const drop = y[i - s] - y[i];
      if (drop > 1e-10)
        edges.push({ axis: 'RGB'[axis], drop, start: endpoint(i - s), end: endpoint(i) });
    }
  }
  return edges.sort((a, b) => b.drop - a.drop);
}

export function analyzePortraits() {
  return [
    analyzeProduction(
      'Soft Portrait',
      [0.91, 0.92, 0.055, 0.015, 0.044],
      'production',
      'Production',
    ),
    ...[fixture, ...candidates, ...richPortraits].map((recipe, i) =>
      analyzeRecipe(
        recipe,
        i ? recipe.name.replace('Soft Portrait ', '').replace(' - ', ' · ') : '05.3 fixture',
        i !== 0,
      ),
    ),
  ];
}

export function analyzeRecipe(recipe, name = recipe.name, editable = true) {
  const { text, stats } = generate(recipe, 33);
  return inspectProfile({
    id: recipe.id,
    name,
    recipe,
    text: editable ? text : undefined,
    cube: parseCube(text),
    direct: compile(recipe),
    stats,
  });
}

function inspectProfile({ id, name, cube, text, direct, stats, recipe }) {
  if (cube.size !== 33) throw new Error('Expected 33³ studio LUT');
  const { metrics, patches } = measureCube(cube);
  const skin = skinNames.map((k) => displacement(k, patches));
  const hue = colors.map((k) => displacement(k, patches));
  const edges = inspectEdges(cube, direct);
  if (edges.length !== metrics.reversals) throw new Error('Edge count disagreement');
  const report = {
    id,
    name,
    stats,
    metrics,
    skin,
    hue,
    // Keep the largest examples in the studio for heavily clipped legacy LUTs.
    edges: edges.slice(0, 500),
    interpolation: interpolation(cube, direct),
    meanHue: mean(skin.map((p) => Math.abs(p.hue))),
    maxHue: Math.max(...skin.map((p) => Math.abs(p.hue))),
    meanChroma: mean(skin.map((p) => p.chroma)),
    maxDrop: edges[0]?.drop ?? 0,
  };
  return { id, cube, text, report, recipe, direct };
}
