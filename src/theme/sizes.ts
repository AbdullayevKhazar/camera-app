import { defineTokens } from './defineTokens';
import { spacing } from './spacing';

export const sizes = defineTokens({
  // A small face still needs a minimumTarget-sized interactive wrapper.
  button: { small: 36, standard: 44, large: 52, shutter: 80 },
  icon: { small: 16, standard: 22, large: 26 },
  capsuleHeight: 44,
  screenHorizontalPadding: spacing[16],
  minimumTarget: 44,
});
