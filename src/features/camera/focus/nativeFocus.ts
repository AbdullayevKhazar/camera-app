import type { Bias, Frame, LockState, Point, Size } from './focus';

type Identity = { cameraID: string; generation: string };
export type ControlSnapshot = Identity & {
  applied: Record<string, number>;
  custom: boolean;
  bias: Bias | [];
  torch: boolean;
};
export type FocusSnapshot = Identity &
  LockState & {
    epoch: string;
    frame: Frame;
    bounds: Size;
    serial: number;
    point?: Point;
    recording: boolean;
    lockFocus: boolean;
    lockExposure: boolean;
    pointFocus: boolean;
    pointExposure: boolean;
    focusing: boolean;
    metering: boolean;
    manualFocus: boolean;
    customExposure: boolean;
  };

// The overlay is the only subscriber. Device observations don't render the
// camera screen or invalidate an in-progress EV drag.
export function createFocusBridge(cameraID: string) {
  let generation: string | undefined;
  let current: FocusSnapshot | undefined;
  const listeners = new Set<() => void>();
  function accepts(id: Identity) {
    return !!generation && id.cameraID === cameraID && generation === id.generation;
  }
  return {
    generation: () => generation,
    accepts,
    reset(id?: string, token?: string) {
      generation = id === cameraID ? token : undefined;
      if (!current) return;
      current = undefined;
      listeners.forEach((listener) => listener());
    },
    receive(next: FocusSnapshot) {
      if (!accepts(next) || (current && next.serial < current.serial)) return;
      if (
        current &&
        current.epoch === next.epoch &&
        current.frame.width === next.frame.width &&
        current.frame.height === next.frame.height
      ) {
        next = { ...next, frame: current.frame, bounds: current.bounds };
        if (current.serial === next.serial && next.point && current.point)
          next.point = current.point;
      }
      current = next;
      listeners.forEach((listener) => listener());
    },
    read: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export type FocusBridge = ReturnType<typeof createFocusBridge>;

export function nativeFrame(snapshot: FocusSnapshot | undefined, bounds: Size, recording: boolean) {
  if (
    !snapshot ||
    snapshot.recording !== recording ||
    Math.abs(snapshot.bounds.width - bounds.width) > 1 ||
    Math.abs(snapshot.bounds.height - bounds.height) > 1
  )
    return;
  const { frame } = snapshot;
  if (
    frame.width > 0 &&
    frame.height > 0 &&
    frame.x >= -1 &&
    frame.y >= -1 &&
    frame.x + frame.width <= bounds.width + 1 &&
    frame.y + frame.height <= bounds.height + 1
  )
    return frame;
}
