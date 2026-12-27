// Leaves are [default, inclusive minimum, inclusive maximum] or a boolean.
export const hues = Object.freeze({
  red: 29,
  orange: 55,
  yellow: 100,
  green: 145,
  cyan: 195,
  blue: 264,
  purple: 300,
  magenta: 330,
});
const unit = [0, 0, 1],
  stops = [0, -1, 1],
  angle = [0, 0, 360];
const curve = (bounds) => Object.fromEntries(Object.keys(hues).map((name) => [name, bounds]));
const region = (center, width) => ({
  hue: angle,
  strength: [0, 0, 0.08],
  center: [center, 0, 1],
  width: [width, 0.05, 1],
  softness: [0.8, 0.1, 1],
});
const schema = {
  intensity: [1, 0, 1],
  tone: {
    blackPoint: [0, 0, 0.2],
    lift: [0, 0, 0.2],
    toe: [0, 0, 0.9],
    softness: [0.5, 0, 1],
    contrast: [1, 0.5, 1.9],
    pivot: [0.55, 0.15, 0.85],
    shoulder: [0, 0, 0.9],
    rollOff: [0.5, 0, 1],
    whitePoint: [1, 0.8, 1],
  },
  hue: { rotation: curve([0, -45, 45]), chroma: curve(stops), lightness: curve([0, -0.12, 0.12]) },
  chroma: {
    global: stops,
    vibrance: stops,
    shadows: stops,
    midtones: stops,
    highlights: stops,
    protection: [0.7, 0, 1],
  },
  skin: {
    strength: unit,
    center: [48, 0, 360],
    width: [42, 5, 100],
    softness: [0.8, 0.1, 1],
    minChroma: [0.01, 0, 0.1],
    maxChroma: [0.18, 0.04, 0.4],
    minLight: [0.15, 0, 0.6],
    maxLight: [0.96, 0.4, 1],
  },
  neutral: { strength: [1, 0, 1], width: [0.045, 0.005, 0.15], tint: unit },
  split: {
    balance: [0, -0.25, 0.25],
    shadows: region(0.2, 0.4),
    midtones: region(0.55, 0.4),
    highlights: region(0.9, 0.4),
  },
  gamut: { knee: [0.82, 0.25, 0.97] },
  monochrome: {
    enabled: false,
    red: [0.2126, 0, 1],
    green: [0.7152, 0, 1],
    blue: [0.0722, 0, 1],
    toning: false,
  },
};

function object(value, path) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype)
    throw new TypeError('Expected plain object at ' + path);
}

function settings(spec, input, path) {
  if (Array.isArray(spec)) {
    const [fallback, min, max] = spec;
    if (input === undefined) return fallback;
    if (!Number.isFinite(input) || input < min || input > max)
      throw new RangeError('Invalid ' + path);
    return input;
  }
  if (typeof spec === 'boolean') {
    if (input !== undefined && typeof input !== 'boolean') throw new TypeError('Invalid ' + path);
    return input ?? spec;
  }
  if (input === undefined) input = {};
  object(input, path);
  for (const key of Object.keys(input))
    if (!Object.hasOwn(spec, key)) throw new Error('Unknown ' + path + '.' + key);
  return Object.freeze(
    Object.fromEntries(
      Object.entries(spec).map(([key, child]) => [
        key,
        settings(child, input[key], path + '.' + key),
      ]),
    ),
  );
}

export function recipe(config) {
  object(config, 'recipe');
  const { id, version, name, family, input = 'sRGB', ...options } = config;
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(id))
    throw new Error('Invalid recipe id');
  if (!Number.isSafeInteger(version) || version < 1) throw new Error('Invalid recipe version');
  for (const text of [name, family])
    if (typeof text !== 'string' || !text.trim() || /["\r\n#]/.test(text))
      throw new Error('Invalid recipe name or family');
  if (input !== 'sRGB') throw new Error('Expected encoded SDR sRGB');
  const result = settings(schema, options, 'recipe');
  const { skin, monochrome: m } = result;
  if (skin.minChroma >= skin.maxChroma || skin.minLight >= skin.maxLight)
    throw new Error('Invalid skin range');
  if (m.red + m.green + m.blue < 1e-6) throw new Error('Invalid monochrome weights');
  return Object.freeze({ id, version, name, family, input, ...result });
}

export function isIdentity({ tone: t, hue, chroma: c, split, monochrome }) {
  return (
    !monochrome.enabled &&
    !t.blackPoint &&
    !t.lift &&
    !t.toe &&
    !t.shoulder &&
    t.whitePoint === 1 &&
    t.contrast === 1 &&
    Object.values(hue).every((curve) => Object.values(curve).every((v) => v === 0)) &&
    !c.global &&
    !c.vibrance &&
    !c.shadows &&
    !c.midtones &&
    !c.highlights &&
    !split.shadows.strength &&
    !split.midtones.strength &&
    !split.highlights.strength
  );
}
