// A single camera screen owns these values. React subscribers read only the
// snapshot they display. Manual commands never change the preview settings.
export function createCameraValues() {
  const listeners = new Set<() => void>();
  const manual = new Map<string, number>();
  // Swift restores custom exposure across format changes and recovery.
  // A new limits snapshot clears the readouts, not the exposure mode.
  let customExposure = false;
  let effects: Record<string, number> = {};
  let hasEffects = false;
  let mix = 1;
  const notify = () => listeners.forEach((listener) => listener());

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    mix: () => mix,
    effects: () => effects,
    hasEffects: () => hasEffects,
    manual: (key: string) => manual.get(key),
    customExposure: () => customExposure,
    reconcile(applied: Record<string, number>, custom: boolean) {
      let changed = customExposure !== custom;
      customExposure = custom;
      for (const [key, value] of Object.entries(applied)) {
        if (!Number.isFinite(value) || manual.get(key) === value) continue;
        manual.set(key, value);
        changed = true;
      }
      if (changed) notify();
    },
    clearCustomExposure() {
      if (!customExposure) return;
      customExposure = false;
      notify();
    },
    setMix(value: number) {
      if (!Number.isFinite(value)) return;
      value = Math.max(0, Math.min(1, value));
      if (mix === value) return;
      mix = value;
      notify();
    },
    setEffect(key: string, value: number) {
      if ((effects[key] ?? 0) === value) return;
      effects = { ...effects, [key]: value };
      if (value === 0) delete effects[key];
      hasEffects = value !== 0 || Object.keys(effects).length > 0;
      notify();
    },
    resetFilm() {
      if (!hasEffects) return;
      effects = {};
      hasEffects = false;
      notify();
    },
    setManual(key: string, value: number) {
      const enteringCustom = !customExposure && (key === 'ISO' || key === 'Shutter ms');
      if (!enteringCustom && manual.get(key) === value) return;
      if (enteringCustom) customExposure = true;
      manual.set(key, value);
      notify();
    },
    resetManual() {
      if (!manual.size) return;
      manual.clear();
      notify();
    },
  };
}

export type CameraValues = ReturnType<typeof createCameraValues>;
