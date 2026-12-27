import { recipe } from '../generator/recipe.mjs';

// Positive linear-light weights keep each channel's contribution monotonic.
// The generator normalizes the sum before applying the photographic curve.
const mixer = (red, green, blue) => ({ enabled: true, red, green, blue });

export const noir = [
  {
    id: 'noir-classic',
    name: 'Noir Classic',
    monochrome: mixer(0.27, 0.61, 0.12),
    tone: {
      lift: 0.017,
      toe: 0.085,
      softness: 0.38,
      contrast: 1.175,
      pivot: 0.55,
      shoulder: 0.185,
      rollOff: 0.35,
      whitePoint: 0.991,
    },
  },
  {
    id: 'noir-contrast',
    name: 'Noir Contrast',
    monochrome: mixer(0.19, 0.735, 0.075),
    tone: {
      lift: 0.009,
      toe: 0.075,
      softness: 0.5,
      contrast: 1.495,
      pivot: 0.56,
      shoulder: 0.145,
      rollOff: 0.44,
      whitePoint: 0.996,
    },
  },
  {
    id: 'noir-portrait',
    name: 'Noir Portrait',
    monochrome: mixer(0.435, 0.465, 0.1),
    tone: {
      lift: 0.024,
      toe: 0.075,
      softness: 0.34,
      contrast: 1.135,
      pivot: 0.49,
      shoulder: 0.275,
      rollOff: 0.32,
      whitePoint: 0.985,
    },
  },
  {
    id: 'noir-silver',
    name: 'Noir Silver',
    monochrome: mixer(0.22, 0.53, 0.25),
    tone: {
      lift: 0.016,
      toe: 0.065,
      softness: 0.33,
      contrast: 1.245,
      pivot: 0.445,
      shoulder: 0.095,
      rollOff: 0.43,
      whitePoint: 0.998,
    },
  },
  {
    id: 'noir-street',
    name: 'Noir Street',
    monochrome: mixer(0.36, 0.605, 0.035),
    tone: {
      lift: 0.009,
      toe: 0.105,
      softness: 0.45,
      contrast: 1.425,
      pivot: 0.59,
      shoulder: 0.175,
      rollOff: 0.4,
      whitePoint: 0.99,
    },
  },
  {
    id: 'noir-1975',
    name: 'Noir 1975',
    monochrome: { ...mixer(0.34, 0.485, 0.175), toning: true },
    tone: {
      lift: 0.058,
      toe: 0.055,
      softness: 0.29,
      contrast: 1.295,
      pivot: 0.545,
      shoulder: 0.205,
      rollOff: 0.3,
      whitePoint: 0.983,
    },
    split: { midtones: { hue: 68, strength: 0.0018, center: 0.57, width: 0.4, softness: 1 } },
  },
].map((options) => recipe({ ...options, version: 1, family: 'noir' }));
