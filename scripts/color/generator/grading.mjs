import { hues } from './recipe.mjs';
import { wrap, fromPolar } from './oklab.mjs';

function smooth(x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return x * x * (3 - 2 * x);
}
function windowWeight(distance, width, softness) {
  return smooth((width - Math.abs(distance)) / (width * softness));
}

const names = Object.keys(hues);
// Interpolate independent curves between hue anchors, including the final seam.
export function hueAdjustments(h, curves) {
  const angle = wrap(h - hues.red) + hues.red;
  let i = 0;
  while (i + 1 < names.length && hues[names[i + 1]] <= angle) i++;
  const left = names[i],
    right = names[(i + 1) % names.length];
  const span = wrap(hues[right] - hues[left]);
  const t = smooth((angle - hues[left]) / span);
  const at = (curve) => curve[left] + t * (curve[right] - curve[left]);
  return [at(curves.rotation), at(curves.chroma), at(curves.lightness)];
}

export function skinWeight([L, c, h], mask) {
  const band = (x, min, max) => windowWeight(x - (min + max) / 2, (max - min) / 2, mask.softness);
  return (
    mask.strength *
    windowWeight(wrap(h - mask.center + 180) - 180, mask.width, mask.softness) *
    band(c, mask.minChroma, mask.maxChroma) *
    band(L, mask.minLight, mask.maxLight)
  );
}

// Chroma adjustments in stops. Attenuate boosts on saturated colors.
export function chromaScale([L, c], settings, selective, weight) {
  const { global, vibrance, shadows, midtones, highlights, protection } = settings;
  const saturation = smooth(c / 0.24);
  const tonal = shadows * (1 - L) ** 2 + midtones * 2 * L * (1 - L) + highlights * L ** 2;
  const stops = global + tonal + vibrance * (1 - saturation) + selective;
  return 2 ** (weight * stops * (stops > 0 ? 1 - protection * saturation : 1));
}

export function gradeColor(source, L, options) {
  const [, c, h] = source;
  const { neutral, skin, chroma, hue } = options;
  const chromatic = smooth(c / neutral.width);
  const editable = (1 - skinWeight(source, skin)) * smooth(source[0] / 0.28);
  const protect = 1 - neutral.strength * (1 - chromatic);
  const influence = chromatic * editable;
  const [rotation, selective, lightness] = hueAdjustments(h, hue);
  const scale = chromaScale(source, chroma, selective * chromatic, protect * editable);
  const adjusted = fromPolar([
    L + lightness * 4 * L * (1 - L) * influence,
    c * scale,
    h + rotation * influence,
  ]);
  return splitTone(adjusted, options.split, editable * (protect + (1 - protect) * neutral.tint));
}

export function splitTone([L, a, b], split, weight) {
  for (const region of [split.shadows, split.midtones, split.highlights]) {
    if (!region.strength) continue;
    const amount = windowWeight(L - region.center - split.balance, region.width, region.softness);
    const [, x, y] = fromPolar([
      L,
      region.strength * weight * amount * 4 * L * (1 - L),
      region.hue,
    ]);
    a += x;
    b += y;
  }
  return [L, a, b];
}
