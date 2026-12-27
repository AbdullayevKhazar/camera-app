// All factors arriving from an engine are native. UI math uses display units.
export type ZoomCapabilities = {
  min: number;
  max: number;
  multiplier: number;
  optical: readonly number[];
  ramp: boolean;
  duringRecording: boolean;
};

export type ZoomOrigin = 'pinch' | 'drag' | 'preset' | 'reset';
export type ZoomSource = {
  capabilities: ZoomCapabilities;
  read: () => number;
  isRamping?: () => boolean;
  subscribe: (notify: (origin: ZoomOrigin) => void) => () => void;
  request: (factor: number, kind: 'drag' | 'preset' | 'ramp') => void | Promise<void>;
};

export type ZoomIntent = Parameters<ZoomSource['request']>[1];
export type ZoomEngine = {
  zoom(cameraID: string, generation: number, factor: number, intent: ZoomIntent): Promise<void>;
};
export type ZoomSnapshot = Partial<ZoomCapabilities> & {
  version: number;
  cameraID: string;
  generation: number;
  sequence: number;
  origin: ZoomOrigin;
  final: boolean;
  factor?: number;
};

// A generation owns its own readout and at most one queued trailing command.
// Only source replacement notifies the camera screen. Factor events go directly
// to the selected readout, wheel and crossing detector.
export function createZoomBridge(cameraID: string) {
  const subscribers = new Set<() => void>();
  let view: ZoomEngine | null = null;
  let generation = -1;
  let sequence = -1;
  let active: ReturnType<typeof bind> | undefined;

  function bind(caps: ZoomCapabilities, initial: number, token: number) {
    const listeners = new Set<(origin: ZoomOrigin) => void>();
    let applied = initial;
    let ramping = false;
    let pinching = false;
    let sending = false;
    let startingRamp = false;
    let pending: { factor: number; intent: ZoomIntent } | undefined;
    function update(value: number, origin: ZoomOrigin, final: boolean) {
      applied = value;
      ramping = origin === 'preset' && !final;
      pinching = origin === 'pinch' && !final;
      if (origin === 'pinch' || origin === 'reset') pending = undefined;
      listeners.forEach((notify) => notify(origin));
    }
    async function drain() {
      if (sending || !pending || active?.source !== source) return;
      const command = pending;
      pending = undefined;
      sending = true;
      startingRamp = command.intent === 'ramp';
      try {
        if (!view) throw new Error('Camera detached');
        await view.zoom(cameraID, token, command.factor, command.intent);
      } catch {
        if (active?.source === source && !pinching && !pending) update(applied, 'reset', true);
      } finally {
        sending = false;
        startingRamp = false;
        if (pending) void drain();
      }
    }
    const source: ZoomSource = {
      capabilities: caps,
      read: () => applied,
      isRamping: () => !pinching && (ramping || startingRamp || pending?.intent === 'ramp'),
      subscribe(notify) {
        listeners.add(notify);
        return () => {
          listeners.delete(notify);
        };
      },
      request(factor, intent) {
        if (active?.source !== source || pinching || !Number.isFinite(factor)) return;
        pending = {
          factor: Math.min(caps.max, Math.max(caps.min, factor)),
          intent: intent === 'ramp' && !caps.ramp ? 'preset' : intent,
        };
        void drain();
      },
    };
    return { source, update };
  }

  function replace(next: typeof active) {
    if (active === next) return;
    active = next;
    subscribers.forEach((notify) => notify());
  }
  return {
    read: () => active?.source,
    subscribe(notify: () => void) {
      subscribers.add(notify);
      return () => {
        subscribers.delete(notify);
      };
    },
    attach(engine: ZoomEngine | null) {
      view = engine;
      return () => {
        view = null;
        sequence = generation = -1;
        replace(undefined);
      };
    },
    receive({ nativeEvent: event }: { nativeEvent: ZoomSnapshot }) {
      if (
        !view ||
        event.cameraID !== cameraID ||
        event.version !== 1 ||
        !Number.isSafeInteger(event.generation) ||
        event.generation < generation ||
        !Number.isSafeInteger(event.sequence) ||
        event.sequence <= sequence
      )
        return;
      sequence = event.sequence;
      const changed = generation !== event.generation;
      generation = event.generation;
      const { min, max, multiplier, optical, ramp, duringRecording, factor } = event;
      if (
        min === undefined ||
        max === undefined ||
        !multiplier ||
        !Array.isArray(optical) ||
        typeof ramp !== 'boolean' ||
        typeof duringRecording !== 'boolean' ||
        factor === undefined ||
        !Number.isFinite(factor) ||
        factor < min ||
        factor > max
      ) {
        replace(undefined);
        return;
      }
      if (changed || !active) {
        const caps = { min, max, multiplier, optical, ramp, duringRecording };
        replace(zoomRange(caps) ? bind(caps, factor, generation) : undefined);
      } else active.update(factor, event.origin, event.final);
    },
  };
}

export function zoomRange(caps: ZoomCapabilities) {
  const { multiplier } = caps;
  const min = caps.min * multiplier;
  const max = caps.max * multiplier;
  if (
    !Number.isFinite(multiplier) ||
    multiplier <= 0 ||
    !Number.isFinite(min) ||
    min <= 0 ||
    !Number.isFinite(max) ||
    max <= min
  )
    return null;
  const optical = new Set(
    caps.optical.filter((n) => n >= caps.min && n <= caps.max).map((n) => n * multiplier),
  );
  const stops = new Set([min, ...optical]);
  for (const value of [1, 2, 5]) if (value >= min && value <= max) stops.add(value);
  if (stops.size === 1) stops.add(max);
  const presets = [...stops]
    .sort((a, b) => a - b)
    .map((value) => ({ value, optical: optical.has(value) }));
  return { min, max, multiplier, presets, span: Math.log(max / min) };
}
export type ZoomRange = NonNullable<ReturnType<typeof zoomRange>>;

export function zoomEnabled(caps: ZoomCapabilities, recording: boolean, disabled: boolean) {
  return !disabled && (!recording || caps.duringRecording);
}

export function clampZoom(range: ZoomRange, value: number) {
  return Number.isNaN(value) ? range.min : Math.max(range.min, Math.min(range.max, value));
}
export function displayZoom(range: ZoomRange, native: number) {
  return clampZoom(range, native * range.multiplier);
}
export function nativeZoom(range: ZoomRange, value: number) {
  return clampZoom(range, value) / range.multiplier;
}
export function positionOf(range: ZoomRange, value: number) {
  return Math.log(clampZoom(range, value) / range.min) / range.span;
}
export function zoomAt(range: ZoomRange, position: number) {
  if (position >= 1) return range.max;
  if (position <= 0) return range.min;
  return clampZoom(range, range.min * Math.exp(position * range.span));
}
export function pinchZoom(range: ZoomRange, initial: number, scale: number) {
  return clampZoom(range, initial * (Number.isFinite(scale) && scale > 0 ? scale : 1));
}
export function dragZoom(range: ZoomRange, value: number, dx: number, travel: number) {
  if (!Number.isFinite(dx) || dx === 0 || travel <= 0) return clampZoom(range, value);
  return zoomAt(range, positionOf(range, value) - dx / travel);
}

// Keep the unsent local value at full precision, even if a previous command
// is still in flight. Termination without a coordinate commits that value.
export function zoomDrag(
  range: ZoomRange,
  initial: number,
  startX: number,
  travel: number,
  updates: { move: (value: number) => void; finish: (value: number) => void; cancel: () => void },
  display: (position: number) => void,
) {
  let value = initial;
  let x = startX;
  let closed = false;
  function update(next: number) {
    value = dragZoom(range, value, next - x, travel);
    x = next;
    display(positionOf(range, value));
  }
  return {
    move(next: number) {
      if (closed || !Number.isFinite(next) || x === next) return;
      update(next);
      updates.move(value);
    },
    finish(last?: number) {
      if (closed) return;
      closed = true;
      if (last !== undefined && Number.isFinite(last) && x !== last) update(last);
      updates.finish(value);
    },
    cancel() {
      closed = true;
      updates.cancel();
    },
  };
}

export function nearestPreset(range: ZoomRange, value: number) {
  return range.presets.reduce((best, p) =>
    Math.abs(Math.log(value / p.value)) < Math.abs(Math.log(value / best.value)) ? p : best,
  );
}

export function zoomFormatter(locale?: string) {
  const formatter = new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false });
  return (value: number) => formatter.format(value) + '×';
}
export const zoomLabel = zoomFormatter();

// Latch each crossing until the finger leaves a 5% band. A fast sweep
// through several presets still produces at most one selection event.
export function presetCrossings(range: ZoomRange, initial: number) {
  let previous = initial;
  const near = (a: number, b: number) => Math.abs(Math.log(a / b)) < 0.05;
  const latched = new Set(range.presets.filter((p) => near(initial, p.value)));
  return (value: number) => {
    let crossed = false;
    for (const preset of range.presets) {
      const v = preset.value;
      if (!latched.has(preset) && ((previous < v && value >= v) || (previous > v && value <= v))) {
        crossed = true;
        latched.add(preset);
      }
      if (!near(value, v)) latched.delete(preset);
    }
    previous = value;
    return crossed;
  };
}
