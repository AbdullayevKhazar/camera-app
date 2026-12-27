import { fromPolar, labToLinear, wrap } from './oklab.mjs';
import { checkRGB } from '../color-space.mjs';

// An inscribed fourth-power surface rounds off competing sRGB faces. Normalize
// each linear channel by the available headroom above or below neutral.
function inside(L, linear) {
  if (L <= 0 || L >= 1) return false;
  const gray = L ** 3;
  let sum = 0;
  for (const x of linear) {
    if (x < 0 || x > 1) return false;
    const ratio = (x - gray) / (x > gray ? 1 - gray : gray);
    const squared = ratio * ratio;
    sum += squared * squared;
  }
  return sum <= 1;
}

// Radius of a conservative sRGB boundary on a constant hue ray.
// Near blue the red channel can cross zero twice before green reaches zero.
// Limit C/L smoothly there so bisection stays on the neutral-connected branch.
function boundary(anchor, slope, h) {
  const d = wrap(h) - 264;
  const blueLimit = 0.55 + 0.025 * d + 0.002 * d * d;
  const [, a, b] = fromPolar([anchor, 1, h]);
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 36; i++) {
    const mid = (lo + hi) / 2;
    const level = anchor + slope * mid;
    if (mid <= level * blueLimit && inside(level, labToLinear([level, mid * a, mid * b]))) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function compressChroma(c, limit, knee) {
  if (
    !Number.isFinite(c) ||
    c < 0 ||
    !Number.isFinite(limit) ||
    limit < 0 ||
    !Number.isFinite(knee) ||
    !(knee > 0 && knee < 1)
  )
    throw new RangeError('Invalid chroma compression parameters');
  if (limit === 0) return 0;
  const start = limit * knee;
  if (c <= start) return c;
  // Unit slope at the join, asymptotically approaching the boundary.
  const width = limit - start;
  return start + width * ((c - start) / (width + (c - start)));
}

export function mapGamut([L, c, h], knee) {
  if (!Number.isFinite(L) || L < 0 || L > 1 || !Number.isFinite(h) || !Number.isFinite(c) || c < 0)
    throw new RangeError('Invalid OKLCH coordinates');
  // Tilt only the highlight rays. A fixed L slice narrows abruptly near bright
  // yellow. Trading some L for chroma keeps the transform smoother between nodes.
  const t = Math.min(1, Math.max(0, (L - 0.64) / 0.26));
  const slope =
    c === 0 ? 0 : Math.min(0.38 * t * t * (3 - 2 * t), (0.5 * L) / c, (16 * (1 - L)) / c);
  const radius = c === 0 || L === 0 || L === 1 ? 0 : boundary(L - slope * c, slope, h);
  const mapped = compressChroma(c, radius, knee);
  const lightnessLoss = slope * (c - mapped);
  const before = labToLinear(fromPolar([L - lightnessLoss, mapped, h]));
  const excess = (rgb) => Math.max(0, ...rgb.map((v) => Math.max(-v, v - 1)));
  const preClamp = excess(before);
  if (!Number.isFinite(preClamp) || preClamp > 1e-12)
    throw new Error('Gamut mapping exceeded numerical tolerance');
  const linear = checkRGB(before.map((v) => Math.max(0, Math.min(1, v))));
  return { linear, compressed: mapped < c, lightnessLoss, preClamp, postClamp: excess(linear) };
}
