import {
  relativeLuminance,
  encodedLuma,
  chroma,
  saturation,
  gradient,
  grayscale,
} from './color-space.mjs';
import { sampleCube } from './cube-sampler.mjs';
import { chart, references, ramps } from './reference-colors.mjs';

const epsilon = 1e-10;
const sum = (values) => values.reduce((total, x) => total + x, 0);

function latticeMetrics({ size, data, min, max }) {
  if (min.some((x) => x !== 0) || max.some((x) => x !== 1))
    throw new Error('Bundled cubes require unit input domain');
  const rangeMin = [1, 1, 1],
    rangeMax = [0, 0, 0],
    zeros = [0, 0, 0],
    ones = [0, 0, 0],
    interiorHitsRGB = [0, 0, 0];
  const reversalsRGB = [0, 0, 0],
    strides = [1, size, size * size];
  const y = new Float64Array(size ** 3);
  let hits = 0,
    interiorHits = 0,
    flatEdges = 0;
  for (let i = 0; i < y.length; i++) {
    const p = data.subarray(i * 3, i * 3 + 3);
    y[i] = relativeLuminance(p);
    const xyz = [i % size, Math.floor(i / size) % size, Math.floor(i / (size * size))];
    const inside = xyz.every((x) => x > 0 && x < size - 1);
    let hit = false;
    for (let c = 0; c < 3; c++) {
      rangeMin[c] = Math.min(rangeMin[c], p[c]);
      rangeMax[c] = Math.max(rangeMax[c], p[c]);
      if (p[c] === 0 || p[c] === 1) {
        hit = true;
        if (p[c] === 0) zeros[c]++;
        else ones[c]++;
        if (inside) interiorHitsRGB[c]++;
      }
      if (xyz[c] > 0) {
        const previous = i - strides[c];
        if (y[i] < y[previous] - epsilon) reversalsRGB[c]++;
        if (p.every((x, j) => x === data[3 * previous + j])) flatEdges++;
      }
    }
    if (hit) {
      hits++;
      if (inside) interiorHits++;
    }
  }
  const interiorNodes = (size - 2) ** 3;
  return {
    rangeMin,
    rangeMax,
    zeros,
    ones,
    hits,
    interiorNodes,
    interiorHits,
    interiorHitsRGB,
    interiorPercent: interiorNodes ? (100 * interiorHits) / interiorNodes : null,
    reversalsRGB,
    reversals: sum(reversalsRGB),
    flatEdges,
  };
}

export function measureRamp(cube, start, end) {
  let previous,
    lastY,
    flat = 0,
    longestFlat = 0,
    falls = 0,
    maxStep = 0;
  for (const rgb of gradient(start, end)) {
    const out = sampleCube(cube, rgb);
    const y = relativeLuminance(out);
    if (previous) {
      const step = Math.max(...out.map((v, c) => Math.abs(v - previous[c])));
      flat = step < epsilon ? flat + 1 : 0;
      longestFlat = Math.max(longestFlat, flat);
      maxStep = Math.max(maxStep, step);
      if (y < lastY - epsilon) falls++;
    }
    previous = out;
    lastY = y;
  }
  return { longestFlat, falls, maxStep };
}

export function measureCube(cube) {
  const lattice = latticeMetrics(cube);
  const gray = (x) => sampleCube(cube, [x, x, x]);
  const tone = (x) => encodedLuma(gray(x));
  const levels = new Set();
  for (const rgb of grayscale(255))
    levels.add(Math.round(255 * encodedLuma(sampleCube(cube, rgb))));
  const gradients = Object.fromEntries(
    Object.entries(ramps).map(([name, [a, b]]) => [name, measureRamp(cube, a, b)]),
  );
  const patches = Object.fromEntries(
    Object.entries(references).map(([name, rgb]) => [name, sampleCube(cube, rgb)]),
  );
  const source = Object.values(chart),
    target = Object.keys(chart).map((name) => patches[name]);
  const ratio = (fn) => sum(target.map(fn)) / sum(source.map(fn));
  const metrics = {
    ...lattice,
    black: gray(0),
    white: gray(1),
    grayOffset: gray(0.5).map((v) => v - 0.5),
    grayFalls: gradients.gray.falls,
    grayLevels: levels.size,
    contrast: 2 * (tone(0.75) - tone(0.25)),
    shadowSeparation: 8 * (tone(0.125) - tone(0)),
    highlightCompression: 1 - 8 * (tone(1) - tone(0.875)),
    chartChroma: ratio(chroma),
    chartSaturation: ratio(saturation),
    chartHits: target.filter((rgb) => rgb.some((v) => v < 1e-9 || v > 1 - 1e-9)).length,
    longestFlat: Object.values(gradients).map((g) => g.longestFlat),
  };
  return { metrics, gradients, patches };
}

export function similarity(a, b) {
  if (a.size !== b.size) throw new Error('Lattice comparison requires equal dimensions');
  let squared = 0,
    peak = 0;
  for (let i = 0; i < a.data.length; i++) {
    const delta = a.data[i] - b.data[i];
    squared += delta * delta;
    peak = Math.max(peak, Math.abs(delta));
  }
  return { rms: 255 * Math.sqrt(squared / a.data.length), peak: 255 * peak };
}
