import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { nativeFrame, type FocusBridge, type FocusSnapshot } from './nativeFocus';
import { AccessibilityInfo, type GestureResponderEvent } from 'react-native';
import { haptics } from '@/utilities/haptics';
import type { CameraValues } from '../cameraValues';
import {
  autoHide,
  focusGesture,
  fullyLocked,
  labels,
  viewfinder,
  type Bias,
  type LockState,
  type Point,
  type Size,
} from './focus';

export type ExposureControl = {
  limits: Bias;
  values: CameraValues;
  adjust: (key: string, value: number) => Promise<boolean>;
};

export type FocusConfig = (
  | {
      native: {
        bridge: FocusBridge;
        requestLock: (snapshot: FocusSnapshot, lock: boolean) => void;
      };
    }
  | {
      native?: undefined;
      streams: readonly Size[];
      landscape: boolean;
    }
) & {
  exposure?: ExposureControl;
  recording: boolean;
};

export type LockControl = LockState & { request: (point: Point | null) => void };

function point({ nativeEvent: e }: GestureResponderEvent) {
  return { x: e.locationX, y: e.locationY };
}

const idle = () => () => {};
const empty = () => undefined;

export function useFocusInteraction(config: FocusConfig | undefined, demoLock?: LockControl) {
  const [bounds, setBounds] = useState<Size>({ width: 0, height: 0 });
  const native = config?.native;
  const snapshot = useSyncExternalStore(
    native?.bridge.subscribe ?? idle,
    native?.bridge.read ?? empty,
  );
  const frame = useMemo(
    () =>
      config &&
      (config.native
        ? nativeFrame(snapshot, bounds, config.recording)
        : viewfinder(bounds, config.streams, config.landscape)),
    [bounds, config, snapshot],
  );
  const lock = useMemo<LockControl | undefined>(() => {
    if (!native) return demoLock;
    if (
      !snapshot ||
      !frame ||
      snapshot.recording ||
      !(snapshot.lockFocus || snapshot.lockExposure || snapshot.focus || snapshot.exposure)
    )
      return;
    return {
      focus: snapshot.focus,
      exposure: snapshot.exposure,
      request: (p) => native.requestLock(snapshot, !!p),
    };
  }, [native, snapshot, frame, demoLock]);
  const [target, setTarget] = useState<{ point: Point; id: number; frame: typeof frame }>();
  const [adjusting, setAdjusting] = useState(false);
  const [activity, setActivity] = useState(0);
  const [fading, setFading] = useState(false);
  const locked = !!(lock?.focus || lock?.exposure);
  const wasLocked = useRef(false);

  const gesture = useMemo(() => {
    if (!frame || native) return;
    function show(p: Point) {
      setFading(false);
      setTarget((previous) => ({ point: p, id: (previous?.id ?? 0) + 1, frame }));
    }
    return focusGesture(
      frame,
      (p) => {
        if (locked) lock?.request(null);
        else show(p);
      },
      lock && !locked
        ? (p) => {
            show(p);
            lock.request(p);
          }
        : undefined,
    );
  }, [frame, lock, locked, native]);

  useLayoutEffect(() => () => gesture?.cancel(), [gesture]);
  const [previous, setPrevious] = useState(frame);
  const [lastPoint, setLastPoint] = useState<Point>();
  if (previous !== frame) {
    setPrevious(frame);
    setTarget(undefined);
    setAdjusting(false);
    setFading(false);
  }
  const accepted = frame ? snapshot?.point : undefined;
  if (accepted !== lastPoint) {
    setLastPoint(accepted);
    if (accepted && frame) {
      setTarget({ point: accepted, id: snapshot?.serial ?? 0, frame });
      setFading(false);
    }
  }

  useLayoutEffect(() => {
    const combined = fullyLocked(lock);
    if (combined && !wasLocked.current && config && !config.recording) {
      haptics.selection();
      AccessibilityInfo.announceForAccessibility(labels.locked);
    }
    wasLocked.current = combined;
  }, [lock, config]);

  const current = target?.frame === frame ? target : undefined;
  useLayoutEffect(() => {
    if (!current) return;
    return autoHide(adjusting, locked, () => setFading(true));
  }, [current, adjusting, locked, activity]);

  return {
    bounds,
    frame,
    locked,
    lock,
    lockLabel:
      snapshot && !snapshot.lockFocus
        ? labels.lockExposure
        : snapshot && !snapshot.lockExposure
          ? labels.lockFocus
          : labels.lock,
    lockCenter:
      native && frame && lock && !locked
        ? () => lock.request({ x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 })
        : gesture?.lockCenter,
    adjusting,
    target: current,
    fading: fading && !locked && !adjusting,
    activity: () => setActivity((n) => n + 1),
    setBounds,
    changeAdjustment(active: boolean) {
      setFading(false);
      setAdjusting(active);
    },
    hide: useCallback(() => setTarget(undefined), []),
    touches: gesture && {
      onTouchStart: (e: GestureResponderEvent) =>
        gesture.begin(point(e), e.nativeEvent.touches.length),
      onTouchMove: (e: GestureResponderEvent) =>
        gesture.move(point(e), e.nativeEvent.touches.length),
      onTouchEnd: (e: GestureResponderEvent) => gesture.end(point(e), e.nativeEvent.touches.length),
      onTouchCancel: () => gesture.cancel(),
    },
  };
}
