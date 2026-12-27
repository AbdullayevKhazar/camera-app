import { GlassView } from 'expo-glass-effect';
import { createContext, useContext, type PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { glass, type GlassVariant } from '@/theme';
import type { GlassMaterial } from './glassCapabilities';
import { resolveSurface } from './surfacePolicy';
import { useGlassCapabilities } from './useGlassCapabilities';

// null outside a material, otherwise the shared Reduce Motion preference.
export const SurfaceMotion = createContext<boolean | null>(null);

export type SurfaceOptions = {
  material?: GlassMaterial;
  effect?: 'regular' | 'clear';
  style?: StyleProp<ViewStyle>;
};

type Props = PropsWithChildren<
  SurfaceOptions & {
    variant?: GlassVariant;
    cornerRadius?: number;
  }
>;

export function GlassSurface({
  material,
  variant = 'panel',
  effect,
  style,
  cornerRadius,
  children,
}: Props) {
  const parent = useContext(SurfaceMotion);
  const capabilities = useGlassCapabilities();
  const recipe = glass[variant];
  const layout = [
    recipe.shape,
    styles.surface,
    style,
    cornerRadius != null && { borderRadius: cornerRadius },
  ];
  const resolved = resolveSurface(parent !== null, capabilities.material, material);
  if (resolved === 'plain') return <View style={layout}>{children}</View>;
  return (
    <SurfaceMotion.Provider value={capabilities.reduceMotion}>
      {resolved === 'glass' ? (
        <GlassView
          {...recipe.native}
          isInteractive={false}
          glassEffectStyle={effect ?? recipe.native.glassEffectStyle}
          style={layout}
        >
          {children}
        </GlassView>
      ) : (
        <View style={[layout, recipe.fallback[resolved]]}>{children}</View>
      )}
    </SurfaceMotion.Provider>
  );
}

const styles = StyleSheet.create({
  surface: { borderCurve: 'continuous', overflow: 'hidden' },
});
