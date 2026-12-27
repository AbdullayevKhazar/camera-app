import { useMemo, useSyncExternalStore } from 'react';
import type { Status } from '../CameraPreview';
import type { CameraValues } from '../cameraValues';
import { exposureEnabled } from './focus';
import type { FocusBridge, FocusSnapshot } from './nativeFocus';
import type { ExposureControl, FocusConfig } from './useFocusInteraction';

export function useCameraFocus(
  bridge: FocusBridge,
  requestLock: (snapshot: FocusSnapshot, lock: boolean) => void,
  caps: Status,
  enabled: boolean,
  video: boolean,
  recording: boolean,
  pro: boolean,
  values: CameraValues,
  adjust: ExposureControl['adjust'],
) {
  const custom = useSyncExternalStore(values.subscribe, values.customExposure);
  const limits = caps.limits?.EV;
  return useMemo<FocusConfig | undefined>(() => {
    if (!enabled || (recording && !video)) return;
    return {
      native: { bridge, requestLock },
      recording,
      exposure:
        limits && exposureEnabled(limits, pro, custom, recording)
          ? { limits, values, adjust }
          : undefined,
    };
  }, [enabled, bridge, requestLock, video, recording, limits, pro, custom, values, adjust]);
}
