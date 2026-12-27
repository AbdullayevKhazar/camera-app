export const black = Object.freeze([0, 0, 0]);
export const white = Object.freeze([1, 1, 1]);

export function checkRGB(rgb, min = black, max = white) {
  if (rgb?.length !== 3) throw new TypeError('Expected an RGB triple');
  for (let c = 0; c < 3; c++) {
    if (!Number.isFinite(rgb[c]) || rgb[c] < min[c] || rgb[c] > max[c])
      throw new RangeError('Non-finite or out-of-domain RGB channel ' + c);
  }
  return rgb;
}

function unit(x) {
  if (!Number.isFinite(x) || x < 0 || x > 1) throw new RangeError('Expected a finite unit value');
}

// IEC 61966-2-1 transfer for normalized sRGB. Keep the two rounded breakpoints.
export function decodeSRGB(x) {
  unit(x);
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

export function encodeSRGB(x) {
  unit(x);
  return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
}

const weighted = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const linearLuminance = (linear) => weighted(checkRGB(linear));
export const relativeLuminance = (encoded) =>
  linearLuminance(Array.from(checkRGB(encoded), decodeSRGB));
export const encodedLuma = (encoded) => weighted(checkRGB(encoded));
export const chroma = (rgb) => Math.max(...checkRGB(rgb)) - Math.min(...rgb);
export function saturation(rgb) {
  const peak = Math.max(...checkRGB(rgb));
  return peak === 0 ? 0 : chroma(rgb) / peak;
}

export function* gradient(start, end, steps = 1024) {
  checkRGB(start);
  checkRGB(end);
  if (!Number.isSafeInteger(steps) || steps < 1) throw new RangeError('Invalid gradient steps');
  for (let i = 0; i <= steps; i++) {
    yield i === steps ? [...end] : Array.from(start, (v, c) => v + (end[c] - v) * (i / steps));
  }
}

export const grayscale = (steps) => gradient(black, white, steps);
