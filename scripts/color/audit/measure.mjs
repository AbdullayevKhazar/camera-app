import {
  black,
  white,
  chroma,
  decodeSRGB,
  encodeSRGB,
  gradient,
  grayscale,
  saturation,
  encodedLuma,
} from '../color-space.mjs';
import { measureCube, measureRamp, similarity } from '../color-metrics.mjs';
import { sampleCube } from '../cube-sampler.mjs';
import { references, ramps } from '../reference-colors.mjs';
import { fromPolar, labToLinear, linearToLab, toPolar, wrap } from '../generator/oklab.mjs';
import { interpolation } from '../portrait/analysis.mjs';
import { errorSummary } from '../studio-metrics.mjs';

const lab = (rgb) => linearToLab(Array.from(rgb, decodeSRGB));
const diff = (a, b) => 100 * Math.hypot(...a.map((v, i) => v - b[i]));
const probes = {
  ...Object.fromEntries(Object.entries(references).filter(([k]) => /skin/i.test(k))),
  'Dark hair': [0.105, 0.073, 0.058],
  'White cloth': [0.92, 0.91, 0.89],
  'Blue sky': references['Blue sky'],
  Foliage: references.Foliage,
  'Red fabric': references['Red fabric'],
  Sunset: [1, 0.46, 0.13],
  'Neon pink': references['Neon pink'],
  'Neon green': references['Neon green'],
  'Cyan LED': [0.04, 0.95, 1],
  'Near black': references['Near black'],
  'Neutral gray': references['Neutral gray'],
  'Near white': references['Near white'],
};
const paths = {
  ...ramps,
  hair: [
    [0.012, 0.008, 0.006],
    [0.25, 0.19, 0.15],
  ],
  cloth: [[0.8, 0.79, 0.77], white],
  sunset: [
    [0.8, 0.12, 0.02],
    [1, 0.8, 0.28],
  ],
  nearBlack: [black, [0.08, 0.08, 0.08]],
  foliage: [
    [0.04, 0.12, 0.02],
    [0.68, 0.9, 0.37],
  ],
  cyanLED: [
    [0, 0.1, 0.14],
    [0.08, 1, 1],
  ],
  neon: [
    [0.15, 0.01, 0.1],
    [1, 0.14, 0.86],
  ],
  blueLight: [
    [0.01, 0.015, 0.19],
    [0.12, 0.42, 1],
  ],
  skin: [references['Dark skin'], references['Light skin']],
};
function quantile(sorted, p) {
  return sorted[Math.ceil(p * sorted.length) - 1];
}
function continuity(cube, mono) {
  let maxStep = 0,
    backwards = 0;
  for (const [L, C] of [
    [0.42, 0.06],
    [0.61, 0.095],
    [0.8, 0.085],
  ]) {
    let last;
    for (let i = 0; i <= 1440; i++) {
      const input = labToLinear(fromPolar([L, C, i / 4])).map(encodeSRGB);
      const rgb = sampleCube(cube, input);
      const v = mono ? 255 * encodedLuma(rgb) : toPolar(lab(rgb))[2];
      if (i) {
        const step = mono ? v - last : wrap(v - last + 180) - 180;
        if (!mono && step < 0) backwards++;
        maxStep = Math.max(maxStep, Math.abs(step));
      }
      last = v;
    }
  }
  return mono ? { maxLumaStep: maxStep } : { maxHueStep: maxStep, backwards };
}
export function measure(cube, direct, mono) {
  const { metrics: m } = measureCube(cube);
  const stress = Object.entries(probes).map(([name, input]) => {
    const output = sampleCube(cube, input),
      a = lab(input),
      b = lab(output);
    return {
      name,
      input,
      output,
      delta: diff(a, b),
      lightness: 100 * (b[0] - a[0]),
      chroma: 100 * (toPolar(b)[1] - toPolar(a)[1]),
      ...(mono
        ? { luma: 255 * encodedLuma(output) }
        : { hue: toPolar(a)[1] < 0.01 ? null : wrap(toPolar(b)[2] - toPolar(a)[2] + 180) - 180 }),
    };
  });
  const gradients = Object.fromEntries(
    Object.entries(paths).map(([key, [a, b]]) => [
      key,
      {
        ...measureRamp(cube, a, b),
        error: errorSummary(gradient(a, b), cube, direct),
      },
    ]),
  );
  const sat = [];
  let maxSpread = 0,
    graySpread = 0,
    neutralShift = 0,
    neutralTint = 0;
  for (let i = 0; i < cube.data.length; i += 3) {
    const rgb = cube.data.subarray(i, i + 3);
    maxSpread = Math.max(maxSpread, 255 * chroma(rgb));
    if (!mono) sat.push(saturation(rgb));
  }
  sat.sort((a, b) => a - b);
  for (const input of grayscale(1024)) {
    const rgb = sampleCube(cube, input);
    graySpread = Math.max(graySpread, 255 * chroma(rgb));
    neutralShift = Math.max(neutralShift, diff(lab(input), lab(rgb)));
    neutralTint = Math.max(neutralTint, 100 * toPolar(lab(rgb))[1]);
  }
  const skin = stress.filter((p) => /skin/i.test(p.name));
  const skinResponse = mono
    ? {
        minSkinGap: Math.min(
          ...['', 'Warm ', 'Cool '].flatMap((prefix) => {
            const values = ['dark', 'medium', 'light'].map(
              (s) =>
                skin.find((p) => p.name.toLowerCase() === (prefix + s + ' skin').toLowerCase())
                  .luma,
            );
            return [values[1] - values[0], values[2] - values[1]];
          }),
        ),
      }
    : { maxSkinHue: Math.max(...skin.map((p) => Math.abs(p.hue))) };
  return {
    metrics: m,
    stress,
    gradients,
    graySpread,
    neutralShift,
    neutralTint,
    ...skinResponse,
    ...continuity(cube, mono),
    ...(mono ? { maxSpread } : { saturation: [0.1, 0.5, 0.9, 0.99].map((p) => quantile(sat, p)) }),
    interpolation: interpolation(cube, direct),
    rampMax: Math.max(...Object.values(gradients).map((g) => g.error.max)),
    flatRuns: Math.max(...Object.values(gradients).map((g) => g.longestFlat)),
    rampFalls: Object.values(gradients).reduce((n, g) => n + g.falls, 0),
  };
}

// Compare all lattice nodes perceptually. Sorting is limited to a reproducible
// 17³ subgrid for the tail percentile, including saturated faces and endpoints.
export function compare(profiles) {
  const tables = profiles.map(({ cube }) => {
    const table = new Float64Array(cube.data.length);
    for (let i = 0; i < table.length; i += 3) table.set(lab(cube.data.subarray(i, i + 3)), i);
    return table;
  });
  const pairs = [];
  for (const [i, a] of profiles.entries())
    for (let j = i + 1; j < profiles.length; j++) {
      const b = profiles[j],
        first = tables[i],
        second = tables[j];
      const { rms, peak } = similarity(a.cube, b.cube);
      let sum = 0,
        small = 0;
      const tail = [];
      for (let k = 0; k < first.length; k += 3) {
        const d =
          100 *
          Math.sqrt(
            (first[k] - second[k]) ** 2 +
              (first[k + 1] - second[k + 1]) ** 2 +
              (first[k + 2] - second[k + 2]) ** 2,
          );
        sum += d;
        if (d < 1) small++;
        const n = k / 3;
        if (
          (n % 33) % 2 === 0 &&
          (Math.floor(n / 33) % 33) % 2 === 0 &&
          Math.floor(n / 1089) % 2 === 0
        )
          tail.push(d);
      }
      const mean = sum / (first.length / 3),
        share = (100 * small) / (first.length / 3);
      const p95 = quantile(
        tail.sort((a, b) => a - b),
        0.95,
      );
      const patches = a.stress.map((p, k) => diff(lab(p.output), lab(b.stress[k].output)));
      const patchMean = patches.reduce((s, x) => s + x, 0) / patches.length;
      const flag =
        peak === 0
          ? 'identical'
          : rms < 6 && mean < 2 && p95 < 4
            ? 'near'
            : rms < 6 || (mean < 1.5 && patchMean < 1.6) || share >= 55 || patchMean < 0.9
              ? 'review'
              : '';
      pairs.push({ a: a.id, b: b.id, rms, peak, mean, p95, share, patchMean, flag });
    }
  return pairs.sort((a, b) => a.mean - b.mean);
}
