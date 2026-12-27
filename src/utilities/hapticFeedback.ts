export type Feedback = 'selection' | 'light' | 'medium' | 'success' | 'warning' | 'error';

export const cameraFeedback = Object.freeze({
  filterSelection: 'selection',
  modeSwitch: 'light',
  zoomStep: 'selection',
  toggleChange: 'light',
  photoCapture: 'medium',
  recordingStart: 'medium',
  recordingStop: 'light',
  exportSuccess: 'success',
  operationFailure: 'error',
} as const satisfies Record<string, Feedback>);

type Policy = { enabled: boolean; audioCaptureActive: boolean };

// One gate across controls. Drop duplicate or overlapping requests instead
// of queuing a vibration for an interaction that already ended.
export function createHaptics(
  emit: (kind: Feedback) => Promise<void>,
  active: () => boolean,
  now: () => number = () => performance.now(),
) {
  let policy: Policy = { enabled: true, audioCaptureActive: false };
  let lastTime = -Infinity;
  const lastByKind: Partial<Record<Feedback, number>> = {};
  let pending = false;

  function request(kind: Feedback) {
    if (!policy.enabled || policy.audioCaptureActive || pending || !active()) return;
    const time = now();
    const interval = kind === 'selection' ? 80 : kind === 'light' || kind === 'medium' ? 120 : 350;
    if (time - lastTime < 50 || time - (lastByKind[kind] ?? -Infinity) < interval) return;
    lastByKind[kind] = time;
    lastTime = time;
    pending = true;
    void deliver(kind);
  }

  async function deliver(kind: Feedback) {
    try {
      await emit(kind);
    } catch {
      // Optional hardware and native modules may be unavailable.
    } finally {
      pending = false;
    }
  }

  return Object.freeze({
    configure(next: Policy) {
      policy = { ...next };
    },
    selection: () => request('selection'),
    light: () => request('light'),
    medium: () => request('medium'),
    success: () => request('success'),
    warning: () => request('warning'),
    error: () => request('error'),
  });
}
