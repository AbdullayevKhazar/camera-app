import { colors } from './colors';
import { defineTokens } from './defineTokens';
import { radius } from './radius';
import { sizes } from './sizes';

export const shutter = defineTokens({
  diameter: sizes.button.shutter,
  stroke: 3,
  disc: 66,
  stop: 34,
  stopRadius: radius[8],
  white: colors.text.primary,
  red: colors.recording.active,
  pressScale: 0.92,
  colorDuration: 220,
});
