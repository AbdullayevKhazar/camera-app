type GlassAPI = Pick<
  typeof import('expo-glass-effect'),
  'isLiquidGlassAvailable' | 'isGlassEffectAPIAvailable'
>;

export function supportsLiquidGlass(platform: string, version: string | number, api: GlassAPI) {
  const major = Number.parseInt(String(version), 10);
  if (platform !== 'ios' || !Number.isFinite(major) || major < 26) return false;
  try {
    return api.isGlassEffectAPIAvailable() && api.isLiquidGlassAvailable();
  } catch {
    // A development client built before ExpoGlassEffect was linked can lack the module.
    return false;
  }
}

export type GlassMaterial = 'glass' | 'translucent' | 'opaque';

export function glassMaterial(
  available: boolean,
  reduceTransparency: boolean,
  reduceMotion: boolean,
): GlassMaterial {
  if (reduceTransparency) return 'opaque';
  return available && !reduceMotion ? 'glass' : 'translucent';
}
