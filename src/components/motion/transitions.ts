type Transition = {
  start: (completion: (result: { finished: boolean }) => void) => void;
  stop: () => void;
};

// Invalidate before stop, including when a completion is already queued on JS.
export function playTransition(animation: Transition, onFinish?: () => void) {
  let active = true;
  animation.start(({ finished }) => {
    if (!active || !finished) return;
    active = false;
    onFinish?.();
  });
  return () => {
    active = false;
    animation.stop();
  };
}

export function replacementDirection(
  previous: string | number,
  current: string | number,
  elapsed: number,
  rapidInterval: number,
  reduced: boolean,
) {
  if (reduced || previous === current || elapsed < rapidInterval) return 0;
  if (typeof previous === 'number' && typeof current === 'number')
    return Math.sign(current - previous);
  return 1;
}
