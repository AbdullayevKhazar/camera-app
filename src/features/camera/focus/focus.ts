export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Frame = Point & Size;
export type Bias = readonly [number, number, number];
export type LockState = { focus: boolean; exposure: boolean };
export const reticleSize = 72;
export function focusLabels(locale: string) {
  if (locale.split('-')[0] === 'az')
    return {
      exposure: 'Ekspozisiya kompensasiyası',
      viewfinder: 'Vizör',
      lock: 'Fokusu və ekspozisiyanı mərkəzdə kilidlə',
      lockFocus: 'Fokusu mərkəzdə kilidlə',
      lockExposure: 'Ekspozisiyanı mərkəzdə kilidlə',
      locked: 'Fokus və ekspozisiya kilidləndi',
      unlock: 'Fokus və ekspozisiya kilidini aç',
      unlockFocus: 'Fokus kilidini aç',
      unlockExposure: 'Ekspozisiya kilidini aç',
    };
  return {
    exposure: 'Exposure compensation',
    viewfinder: 'Viewfinder',
    lock: 'Lock focus and exposure at center',
    lockFocus: 'Lock focus at center',
    lockExposure: 'Lock exposure at center',
    locked: 'Focus and exposure locked',
    unlock: 'Unlock focus and exposure',
    unlockFocus: 'Unlock focus',
    unlockExposure: 'Unlock exposure',
  };
}
export const labels = focusLabels(new Intl.NumberFormat().resolvedOptions().locale);
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

// Development example only. Production receives the fitted native frame.
export function viewfinder(
  bounds: Size,
  streams: readonly Size[],
  landscape: boolean,
): Frame | null {
  if (!streams.length || !(bounds.width > 0 && bounds.height > 0)) return null;
  let { width, height } = bounds;
  for (const stream of streams) {
    const w = landscape ? stream.width : stream.height;
    const h = landscape ? stream.height : stream.width;
    if (!(w > 0 && h > 0 && Number.isFinite(w + h))) return null;
    const scale = Math.min(bounds.width / w, bounds.height / h);
    width = Math.min(width, w * scale);
    height = Math.min(height, h * scale);
  }
  return { x: (bounds.width - width) / 2, y: (bounds.height - height) / 2, width, height };
}

export function contains(rect: Frame, p: Point) {
  return p.x >= rect.x && p.y >= rect.y && p.x < rect.x + rect.width && p.y < rect.y + rect.height;
}

export function focusLayout(
  point: Point,
  bounds: Size,
  top: number,
  bottom: number,
  target: number,
) {
  const half = reticleSize / 2;
  const x = clamp(point.x, half + 2, bounds.width - half - 2);
  const y = clamp(point.y, half + 2, bounds.height - half - 2);
  const right = x + half + target <= bounds.width;
  const left = right ? x + half : x - half - target;
  const height = Math.min(140 + target, bounds.height - top - bottom);
  const slider =
    height >= target * 2 && left >= 0
      ? {
          left,
          top: clamp(y - height / 2, top, bounds.height - bottom - height),
          height,
        }
      : null;
  return { left: x - half, top: y - half, slider };
}

export function exposureEnabled(
  range: Bias | undefined,
  pro: boolean,
  custom: boolean,
  recording: boolean,
) {
  return (
    pro &&
    !custom &&
    !recording &&
    !!range &&
    range.every(Number.isFinite) &&
    range[0] < range[1] &&
    range[2] >= range[0] &&
    range[2] <= range[1]
  );
}

export function exposureFormatter(locale?: string) {
  const format = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
    useGrouping: false,
  });
  return (ev: number) => format.format(Math.abs(ev) < 0.05 ? 0 : ev) + ' EV';
}

export function evPosition(range: Bias, ev: number, travel: number) {
  return (travel * (range[1] - clamp(ev, range[0], range[1]))) / (range[1] - range[0]);
}

export function exposureDrag(
  range: Bias,
  initial: number,
  startY: number,
  travel: number,
  updates: { move: (v: number) => void; finish: (v: number) => void; cancel: () => void },
  draw: (offset: number) => void,
) {
  let y = startY;
  let value = initial;
  let closed = false;
  function update(next: number) {
    if (!Number.isFinite(next) || travel <= 0 || next === y) return;
    value = clamp(value + ((y - next) * (range[1] - range[0])) / travel, range[0], range[1]);
    y = next;
    draw(evPosition(range, value, travel));
  }
  return {
    move(next: number) {
      if (closed) return;
      update(next);
      updates.move(value);
    },
    finish(next?: number) {
      if (closed) return;
      closed = true;
      if (next !== undefined) update(next);
      updates.finish(value);
    },
    cancel() {
      closed = true;
      updates.cancel();
    },
  };
}

export function fullyLocked(state?: LockState) {
  return state?.focus === true && state.exposure === true;
}

export function autoHide(adjusting: boolean, locked: boolean, hide: () => void) {
  if (adjusting || locked) return;
  const timer = setTimeout(hide, 2500);
  return () => clearTimeout(timer);
}

// Passive observation only. The UIKit recognizers on the preview remain
// responsible for the camera. A second finger permanently disqualifies a tap.
export function focusGesture(frame: Frame, tap: (p: Point) => void, hold?: (p: Point) => void) {
  let start: Point | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    start = undefined;
    clearTimeout(timer);
  }
  function valid(p: Point) {
    return start && contains(frame, p) && Math.hypot(start.x - p.x, start.y - p.y) <= 10;
  }
  return {
    lockCenter: hold
      ? () => {
          cancel();
          hold({ x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 });
        }
      : undefined,
    begin(p: Point, count: number) {
      cancel();
      if (count !== 1 || !contains(frame, p)) return;
      start = p;
      timer = setTimeout(() => {
        if (!start) return;
        cancel();
        hold?.(p);
      }, 500);
    },
    move(p: Point, count: number) {
      if (count !== 1 || !valid(p)) cancel();
    },
    end(p: Point, remaining: number) {
      const accept = remaining === 0 && valid(p);
      cancel();
      if (accept) tap(p);
    },
    cancel,
  };
}
