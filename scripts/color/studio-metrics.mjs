import { sampleCube } from './cube-sampler.mjs';
import { measureRamp } from './color-metrics.mjs';
import { gradient, grayscale, decodeSRGB, encodeSRGB, chroma } from './color-space.mjs';
import { fromPolar, labToLinear, linearToLab, toPolar, wrap } from './generator/oklab.mjs';
import { ramps } from './reference-colors.mjs';

const gradients = {
  brightYellow: [
    [0.93, 0.73, 0],
    [1, 1, 0.1],
  ],
  orangeSunset: [
    [0.8, 0.12, 0.02],
    [1, 0.8, 0.28],
  ],
  sky: ramps.sky,
  water: [
    [0, 0.25, 0.63],
    [0.06, 1, 1],
  ],
  foliage: [
    [0.04, 0.12, 0.02],
    [0.68, 0.9, 0.37],
  ],
  whites: [
    [0.86, 0.86, 0.86],
    [1, 1, 1],
  ],
  nearBlack: [
    [0, 0, 0],
    [0.08, 0.08, 0.08],
  ],
  saturatedHighlights: [
    [1, 0.94, 0],
    [1, 1, 0.87],
  ],
};

const polar = (rgb) => toPolar(linearToLab(rgb.map(decodeSRGB)));

// Probe between green nodes near the red face. Include the pure R=1 and B=0
// boundaries, which uniform random sampling almost never visits.
function* saturatedWarm(yellow) {
  for (let r = 58; r <= 64; r++)
    for (let g = yellow ? 48 : 16; g < (yellow ? 64 : 48); g++)
      for (let b = 0; b <= (yellow ? 54 : 14); b++) yield [r / 64, (g + 0.5) / 64, b / 64];
}

export function errorSummary(inputs, cube, direct) {
  const errors = [];
  let worst;
  for (const input of inputs) {
    const sampled = sampleCube(cube, input);
    const { rgb: expected, lightnessLoss, compressed } = direct(input);
    const error = 255 * Math.max(...sampled.map((v, i) => Math.abs(v - expected[i])));
    errors.push(error);
    if (!worst || error > worst.error)
      worst = { input, expected, sampled, error, lightnessLoss, compressed };
  }
  errors.sort((a, b) => a - b);
  return {
    samples: errors.length,
    p95: errors[Math.ceil(errors.length * 0.95) - 1],
    max: worst.error,
    worst,
  };
}

// Closed, constant-L/C circles wholly inside sRGB. Include the wrap across red.
function hueSweep(cube, lightness, radius) {
  let previous,
    maxStep = 0,
    backwards = 0,
    total = 0;
  for (let i = 0; i <= 1440; i++) {
    const rgb = labToLinear(fromPolar([lightness, radius, i / 4])).map(encodeSRGB);
    const [, , hue] = polar(sampleCube(cube, rgb));
    if (i) {
      const step = wrap(hue - previous + 180) - 180;
      total += step;
      if (step < 0) backwards++;
      maxStep = Math.max(maxStep, Math.abs(step));
    }
    previous = hue;
  }
  return { lightness, radius, maxStep, backwards, total };
}

function neutralDrift(cube) {
  let peakSpread = 0,
    peakChroma = 0,
    whiteSpread = 0;
  for (const input of grayscale(1024)) {
    const rgb = sampleCube(cube, input);
    const spread = 255 * chroma(rgb);
    peakSpread = Math.max(peakSpread, spread);
    peakChroma = Math.max(peakChroma, polar(rgb)[1]);
    if (input[0] >= 0.9) whiteSpread = Math.max(whiteSpread, spread);
  }
  return { peakSpread, peakChroma, whiteSpread };
}

export function measureStudioGradients({ cube, direct }, extraRamps = {}) {
  const report = {};
  report.neutrals = neutralDrift(cube);
  report.hueSweeps = [
    hueSweep(cube, 0.42, 0.06),
    hueSweep(cube, 0.61, 0.095),
    hueSweep(cube, 0.8, 0.085),
  ];
  report.gradients = Object.fromEntries(
    Object.entries({ ...gradients, ...extraRamps }).map(([key, [a, b]]) => [
      key,
      { ...measureRamp(cube, a, b), interpolation: errorSummary(gradient(a, b), cube, direct) },
    ]),
  );
  report.saturated = {
    yellow: errorSummary(saturatedWarm(true), cube, direct),
    orange: errorSummary(saturatedWarm(false), cube, direct),
  };
  return report;
}
