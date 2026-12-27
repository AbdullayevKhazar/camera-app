export type ShutterState = {
  video: boolean;
  recording: boolean;
  busy: boolean;
  disabled: boolean;
};

export function shutterState({ video, recording, busy, disabled }: ShutterState) {
  const action = recording ? 'stop' : video ? 'start' : 'photo';
  return {
    action,
    label: busy ? 'processing' : action,
    blocked: busy || disabled,
    red: recording || video,
    square: recording,
    opacity: busy ? 0.7 : disabled ? 0.4 : 1,
  } as const;
}

// A native command can resolve before its status event. The caller owns
// busy and recording. This gate covers the gap before React commits and
// the microphone permission prompt, which can precede busy.
export function createShutterGate(initial: ShutterState) {
  let current = initial;
  let pending: object | undefined;
  let armed = false;
  return {
    pressIn() {
      armed = !pending && !shutterState(current).blocked;
    },
    update(next: ShutterState) {
      // A stop gesture interrupted by the engine must never become a new start.
      if (
        next.busy ||
        next.disabled ||
        next.recording !== current.recording ||
        next.video !== current.video
      )
        armed = false;
      if (next.recording !== current.recording || next.busy) pending = undefined;
      current = next;
    },
    async run(command: () => void | Promise<void>, photoFeedback: () => void, touch: boolean) {
      const { blocked, action } = shutterState(current);
      if (blocked || pending || (touch && !armed)) return;
      armed = false;
      const token = {};
      pending = token;
      try {
        const result = command();
        if (action === 'photo') photoFeedback();
        await result;
      } finally {
        if (pending === token) pending = undefined;
      }
    },
  };
}

// The native driver scales the radius along with the disc. Compensate
// before transforming so the final screen-space corner is exactly 8 pt.
export function shutterGeometry({
  disc,
  stop,
  stopRadius,
}: {
  disc: number;
  stop: number;
  stopRadius: number;
}) {
  const scale = stop / disc;
  return { scale, circleRadius: disc / 2, squareRadius: stopRadius / scale };
}
