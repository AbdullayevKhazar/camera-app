import { black, white, checkRGB } from './color-space.mjs';
import { checkSize } from './cube-parser.mjs';

export function identityCube(size) {
  checkSize(size);
  const data = new Float64Array(3 * size ** 3);
  let i = 0;
  for (let b = 0; b < size; b++)
    for (let g = 0; g < size; g++)
      for (let r = 0; r < size; r++) {
        data[i++] = r / (size - 1);
        data[i++] = g / (size - 1);
        data[i++] = b / (size - 1);
      }
  return { size, min: black, max: white, data };
}

// Reference interpolation in encoded cube coordinates. Red is the fastest axis.
export function sampleCube({ size, data, min, max }, rgb) {
  checkRGB(rgb, min, max);
  const lo = [],
    fraction = [];
  for (let c = 0; c < 3; c++) {
    const x = ((rgb[c] - min[c]) / (max[c] - min[c])) * (size - 1);
    lo[c] = Math.min(Math.floor(x), size - 2);
    fraction[c] = x - lo[c];
  }
  const base = 3 * (lo[0] + size * (lo[1] + size * lo[2]));
  const lerp = (a, b, t) => (t === 1 ? b : a + (b - a) * t);
  const row = (i) => lerp(data[i], data[i + 3], fraction[0]);
  const plane = (i) => lerp(row(i), row(i + 3 * size), fraction[1]);
  return [0, 1, 2].map((c) =>
    lerp(plane(base + c), plane(base + c + 3 * size * size), fraction[2]),
  );
}

// Opaque normalized SDR only. Film is a separate downstream operation.
export function applyIntensity(cube, source, mix) {
  checkRGB(source);
  if (!Number.isFinite(mix) || mix < 0 || mix > 1) throw new RangeError('Invalid LUT intensity');
  if (!mix) return source;
  const target = sampleCube(cube, source);
  return mix === 1 ? target : Array.from(source, (v, c) => v + (target[c] - v) * mix);
}
