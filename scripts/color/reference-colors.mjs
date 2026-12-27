import { black, white } from './color-space.mjs';

// Phase 05.1 synthetic chart inputs. Encoded sRGB codes from
// https://en.wikipedia.org/wiki/ColorChecker#Colors (first 18 chromatic patches).
export const chart = Object.fromEntries(
  [
    ['Dark skin', '735244'],
    ['Light skin', 'c29682'],
    ['Blue sky', '627a9d'],
    ['Foliage', '576c43'],
    ['Blue flower', '8580b1'],
    ['Bluish green', '67bdaa'],
    ['Orange', 'd67e2c'],
    ['Purplish blue', '505ba6'],
    ['Moderate red', 'c15a63'],
    ['Purple', '5e3c6c'],
    ['Yellow green', '9dbc40'],
    ['Orange yellow', 'e0a32e'],
    ['Blue', '383d96'],
    ['Green', '469449'],
    ['Red', 'af363c'],
    ['Yellow', 'e7c71f'],
    ['Magenta', 'bb5695'],
    ['Cyan', '0885a1'],
  ].map(([name, hex]) => [name, hex.match(/../g).map((v) => parseInt(v, 16) / 255)]),
);

export const ramps = {
  gray: [black, white],
  red: [black, [1, 0, 0]],
  green: [black, [0, 1, 0]],
  blue: [black, [0, 0, 1]],
  cyan: [black, [0, 1, 1]],
  magenta: [black, [1, 0, 1]],
  yellow: [black, [1, 1, 0]],
  sky: [
    [0.15, 0.32, 0.65],
    [0.78, 0.88, 1],
  ],
  redOrange: [
    [0.9, 0.08, 0.04],
    [1, 0.65, 0.12],
  ],
  warm: [
    [0.03, 0.02, 0.01],
    [0.98, 0.91, 0.85],
  ],
};

const dark = chart['Dark skin'],
  light = chart['Light skin'];
const medium = dark.map((v, c) => (v + light[c]) / 2);
// Stress cases only. Warm/cool gains operate on encoded codes, not spectral light.
export const references = {
  ...chart,
  'Medium skin': medium,
  'Neutral gray': [0.5, 0.5, 0.5],
  'Near black': [1 / 32, 1 / 32, 1 / 32],
  'Near white': [31 / 32, 31 / 32, 31 / 32],
  'Red fabric': [0.72, 0.06, 0.1],
  'Warm interior': [0.84, 0.58, 0.34],
  'Neon pink': [1, 0.02, 0.62],
  'Neon green': [0.24, 1, 0.01],
  'Pure red': ramps.red[1],
  'Pure green': ramps.green[1],
  'Pure blue': ramps.blue[1],
};
for (const [name, [r, g, b]] of Object.entries({ dark, medium, light })) {
  references['Warm ' + name + ' skin'] = [r * 1.1, g, b * 0.9];
  references['Cool ' + name + ' skin'] = [r * 0.9, g, b * 1.1];
}
