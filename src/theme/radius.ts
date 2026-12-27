export const radius = Object.freeze({
  6: 6,
  8: 8,
  12: 12,
  16: 16,
  20: 20,
  24: 24,
  32: 32,
  pill: 999,
} as const);

export type Radius = keyof typeof radius;
