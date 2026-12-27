import { parseCube } from '../cube-parser.mjs';
import { sampleCube } from '../cube-sampler.mjs';
import { measureCube } from '../color-metrics.mjs';
import { references } from '../reference-colors.mjs';
import { relativeLuminance } from '../color-space.mjs';
import { generate } from './cube-writer.mjs';
import { compile } from './pipeline.mjs';

// Always compare against parsed, rounded output. Use the same non-lattice inputs for all looks.
export function interpolation(config, cube) {
  const direct = compile(config);
  let state = 0x503;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) + 0.5) / 2 ** 32;
  const errors = [];
  let worst;
  for (let i = 0; i < 4096; i++) {
    const input = [random(), random(), random()];
    const expected = direct(input).rgb;
    const sampled = sampleCube(cube, input);
    const error = 255 * Math.max(...sampled.map((v, c) => Math.abs(v - expected[c])));
    if (!worst || error > worst.error) worst = { input, expected, sampled, error };
    errors.push(error);
  }
  errors.sort((a, b) => a - b);
  const mean = errors.reduce((sum, x) => sum + x, 0) / errors.length;
  return { mean, p95: errors[Math.ceil(0.95 * errors.length) - 1], max: worst.error, worst };
}

// A count alone hides severity. Return the end coordinate of the worst
// positive-axis edge, in lattice units, to make local inspection repeatable.
function worstReversal({ size, data }) {
  const y = new Float64Array(size ** 3);
  const strides = [1, size, size * size];
  let worst = null;
  for (let i = 0; i < y.length; i++) {
    y[i] = relativeLuminance(data.subarray(3 * i, 3 * i + 3));
    for (const [axis, stride] of strides.entries()) {
      if (Math.floor(i / stride) % size === 0) continue;
      const drop = y[i - stride] - y[i];
      if (drop > (worst?.drop ?? 1e-10))
        worst = { drop, axis: 'RGB'[axis], end: strides.map((s) => Math.floor(i / s) % size) };
    }
  }
  return worst;
}

export function compare(config, size = 33) {
  const { text, stats } = generate(config, size);
  const cube = parseCube(text);
  const { metrics, patches, gradients } = measureCube(cube);
  const skin = Object.fromEntries(
    Object.keys(references)
      .filter((key) => key.endsWith('skin'))
      .map((key) => [key, patches[key]]),
  );
  return {
    id: config.id,
    size,
    stats,
    metrics,
    worstReversal: metrics.reversals ? worstReversal(cube) : null,
    gradients,
    skin,
    interpolation: interpolation(config, cube),
  };
}
