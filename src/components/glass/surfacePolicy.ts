import type { GlassMaterial } from './glassCapabilities';

export function resolveSurface(nested: boolean, allowed: GlassMaterial, requested?: GlassMaterial) {
  if (nested) return 'plain';
  if (allowed === 'opaque' || requested === 'opaque') return 'opaque';
  if (requested === 'translucent') return 'translucent';
  return allowed;
}

export function segmentChange<T extends string>(
  options: readonly { value: T; disabled?: boolean }[],
  current: T,
  next: string,
) {
  if (current === next) return;
  return options.find((option) => option.value === next && !option.disabled)?.value;
}

export function panelHeight(
  height: number,
  top: number,
  bottom: number,
  margin: number,
  maximum?: number,
) {
  const available = height - top - bottom - 2 * margin;
  return Math.max(0, Math.min(available, maximum ?? available));
}
