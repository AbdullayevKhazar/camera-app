import type { GlassViewProps } from 'expo-glass-effect';
import type { ColorValue, ViewStyle } from 'react-native';
import type { GlassMaterial } from '../components/glass/glassCapabilities';
import { colors } from './colors';
import { defineTokens } from './defineTokens';
import { radius } from './radius';
import { sizes } from './sizes';

type GlassRecipe = {
  native: Pick<GlassViewProps, 'glassEffectStyle' | 'colorScheme' | 'isInteractive'>;
  shape: ViewStyle;
  foreground: ColorValue;
  fallback: Record<Exclude<GlassMaterial, 'glass'>, Pick<ViewStyle, 'backgroundColor'>>;
};

// Use one native material or one fallback fill per surface. The existing
// accessibility hook decides which material is appropriate at runtime.
const surface = {
  native: { glassEffectStyle: 'regular', colorScheme: 'dark', isInteractive: false },
  foreground: colors.text.primary,
  fallback: {
    translucent: { backgroundColor: colors.glass.translucent },
    opaque: { backgroundColor: colors.glass.opaque },
  },
} as const;

const circularControl = {
  ...surface,
  native: { ...surface.native, isInteractive: true },
  shape: { width: sizes.button.standard, height: sizes.button.standard, borderRadius: radius.pill },
} as const;

export const glass = defineTokens({
  circularControl,
  floatingCapsule: {
    ...surface,
    shape: { minHeight: sizes.capsuleHeight, borderRadius: radius.pill },
  },
  toolbar: {
    ...surface,
    shape: { minHeight: sizes.minimumTarget, borderRadius: radius[20] },
  },
  panel: { ...surface, shape: { borderRadius: radius[24] } },
  selectedControl: { ...circularControl, foreground: colors.control.active },
} as const satisfies Record<string, GlassRecipe>);

export type GlassVariant = keyof typeof glass;
