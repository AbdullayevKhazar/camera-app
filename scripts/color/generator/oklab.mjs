// D65 linear sRGB matrices from https://bottosson.github.io/posts/oklab/
// Use channel differences so the rounded coefficients preserve the gray axis.
// Inverse coefficients are derived from the same forward matrices.
const lms = [
  [0.4122214708, 0.5363325363, 0.0514459929],
  [0.2119034982, 0.6806995451, 0.1073969567],
  [0.0883024619, 0.2817188376, 0.6299787005],
];
const axes = [
  [0.2104542553, 0.793617785, -0.0040720468],
  [1.9779984951, -2.428592205, 0.4505937099],
  [0.0259040371, 0.7827717662, -0.808675766],
];

function inverse([[a, b, c], [d, e, f], [g, h, i]]) {
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [
    [e * i - f * h, c * h - b * i, b * f - c * e],
    [f * g - d * i, a * i - c * g, c * d - a * f],
    [d * h - e * g, b * g - a * h, a * e - b * d],
  ].map((row) => row.map((x) => x / det));
}

// Reconstruct each middle coefficient from the exact row sum.
function normalized(matrix, sums) {
  return matrix.map(([a, , c], i) => [a, sums[i] - a - c, c]);
}
const rgb = inverse(normalized(lms, [1, 1, 1]));
const cones = inverse(normalized(axes, [1, 0, 0]));

export function linearToLab([r, g, b]) {
  const [l, m, s] = lms.map(([x, , z]) => Math.cbrt(g + x * (r - g) + z * (b - g)));
  return axes.map(([x, , z], i) => (i === 0 ? m : 0) + x * (l - m) + z * (s - m));
}

// Allow out-of-gamut values until the final gamut map.
export function labToLinear([L, a, b]) {
  const [l, m, s] = cones.map(([, y, z]) => {
    const value = L + y * a + z * b;
    return value * value * value;
  });
  return rgb.map(([x, , z]) => m + x * (l - m) + z * (s - m));
}

export const wrap = (h) => ((h % 360) + 360) % 360;
export function toPolar([L, a, b]) {
  const c = Math.hypot(a, b);
  return [L, c, c < 1e-12 ? 0 : wrap((Math.atan2(b, a) * 180) / Math.PI)];
}
export function fromPolar([L, c, h]) {
  const angle = (wrap(h) * Math.PI) / 180;
  return [L, c * Math.cos(angle), c * Math.sin(angle)];
}
