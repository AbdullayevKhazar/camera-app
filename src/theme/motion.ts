import { defineTokens } from './defineTokens';

// Unit mass and damping close to 2 * sqrt(stiffness) give a quick, quiet settle.
function spring(stiffness: number, damping: number) {
  return { mass: 1, stiffness, damping, overshootClamping: true } as const;
}

export const motion = defineTokens({
  duration: { instant: 80, fast: 120, normal: 180, moderate: 240, smooth: 280, extended: 350 },
  spring: {
    buttonRelease: spring(560, 44),
    gentle: spring(180, 27),
    responsive: spring(680, 50),
    panel: spring(260, 32),
    selection: spring(460, 42),
  },
  press: { down: 0.96, rest: 1 },
  panel: { enterOffset: 12, exitOffset: 8, exitDuration: 220 },
  value: { offset: 4, rapidInterval: 120 },
});
