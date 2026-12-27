import { recipe } from './recipe.mjs';

const portraitMask = { strength: 0.72 };
export const fixtures = [
  { id: 'identity', name: 'Identity' },
  {
    id: 'neutral-photo',
    name: 'Neutral photographic',
    tone: {
      contrast: 1.1,
      toe: 0.18,
      softness: 0.36,
      shoulder: 0.21,
      rollOff: 0.3,
      lift: 0.015,
      whitePoint: 0.995,
    },
  },
  {
    id: 'soft-portrait',
    name: 'Soft portrait',
    tone: { lift: 0.045, contrast: 0.93, shoulder: 0.26, whitePoint: 0.985 },
    skin: portraitMask,
    chroma: { global: -0.07, vibrance: 0.08, highlights: -0.14 },
    hue: { rotation: { green: 3, red: 2 }, chroma: { yellow: -0.12 } },
    neutral: { tint: 0.24 },
    split: { midtones: { hue: 68, strength: 0.009 } },
  },
  {
    id: 'cinematic',
    name: 'Cinematic warm-cool',
    tone: { contrast: 1.14, toe: 0.22, lift: 0.06, shoulder: 0.28, whitePoint: 0.985 },
    hue: {
      rotation: { green: -6, cyan: 5, blue: -4 },
      chroma: { green: -0.15, blue: 0.06 },
      lightness: { blue: -0.018 },
    },
    chroma: { global: -0.08, shadows: -0.18, highlights: -0.24 },
    skin: portraitMask,
    neutral: { tint: 0.38 },
    split: {
      balance: 0.04,
      shadows: { hue: 210, strength: 0.018 },
      highlights: { hue: 72, strength: 0.015 },
    },
  },
  {
    id: 'stress',
    name: 'High-chroma stress test',
    chroma: { global: 1, vibrance: 0.4, protection: 0 },
    gamut: { knee: 0.72 },
  },
  {
    id: 'warm-highlights',
    name: 'Warm highlights',
    split: { highlights: { hue: 65, strength: 0.022, center: 0.84, width: 0.49 } },
    neutral: { tint: 0.65 },
    skin: portraitMask,
  },
  {
    id: 'cool-shadows',
    name: 'Cool shadows',
    split: { shadows: { hue: 236, strength: 0.018, width: 0.52 } },
    neutral: { tint: 0.53 },
    skin: portraitMask,
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    tone: { contrast: 1.18, toe: 0.18, lift: 0.035, shoulder: 0.25, whitePoint: 0.99 },
    monochrome: { enabled: true, red: 0.32, green: 0.58, blue: 0.1 },
  },
].map((config) => recipe({ version: 1, family: 'experimental', ...config }));

if (new Set(fixtures.map((f) => f.id)).size !== fixtures.length)
  throw new Error('Duplicate experimental id');
