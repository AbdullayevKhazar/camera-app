import { useCallback, useLayoutEffect, useSyncExternalStore } from 'react';
import { haptics } from '@/utilities/haptics';
import { useMotionPreference } from '@/components/glass/useGlassCapabilities';
import {
  displayZoom,
  nativeZoom,
  nearestPreset,
  presetCrossings,
  zoomEnabled,
  type ZoomRange,
  type ZoomSource,
} from './zoom';

export function useCameraZoom(
  source: ZoomSource,
  range: ZoomRange,
  recording: boolean,
  disabled: boolean,
) {
  const reduced = useMotionPreference();
  const enabled = zoomEnabled(source.capabilities, recording, disabled);
  const read = useCallback(() => displayZoom(range, source.read()), [source, range]);
  const active = useSyncExternalStore(source.subscribe, () => nearestPreset(range, read()));

  useLayoutEffect(() => {
    if (recording || !enabled) return;
    let crossed = presetCrossings(range, read());
    return source.subscribe((origin) => {
      const value = read();
      if (origin === 'preset' || origin === 'reset') crossed = presetCrossings(range, value);
      else if (crossed(value)) haptics.selection();
    });
  }, [source, range, read, recording, enabled]);

  const send = useCallback(
    (value: number) => {
      if (enabled) return source.request(nativeZoom(range, value), 'drag');
    },
    [source, range, enabled],
  );

  function select(value: number) {
    const factor = nativeZoom(range, value);
    if (!enabled || (!source.isRamping?.() && Math.abs(factor - source.read()) < 1e-6)) return;
    if (!recording) haptics.selection();
    void source.request(factor, !reduced && source.capabilities.ramp ? 'ramp' : 'preset');
  }
  return { active, read, enabled, send, select };
}
