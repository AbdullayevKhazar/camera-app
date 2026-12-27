import { useSyncExternalStore } from 'react';
import { Animated, StyleSheet } from 'react-native';
import { useNumericTransition } from '@/components/motion/useMotion';
import { colors, textScaling, typography } from '@/theme';
import { displayZoom, zoomLabel, type ZoomRange, type ZoomSource } from './zoom';

// Only the tabular readout subscribes at display precision. Never rerender
// the wheel, preview or parent screen for a change of a decimal digit.
const inactive = () => () => {};
export function useDisplayValue(source: ZoomSource, range: ZoomRange, selected = true) {
  return useSyncExternalStore(selected ? source.subscribe : inactive, () =>
    selected ? Math.round(displayZoom(range, source.read()) * 100) / 100 : 0,
  );
}

export function ZoomValueDisplay({
  value,
  continuous,
  large = false,
}: {
  value: number;
  continuous: boolean;
  large?: boolean;
}) {
  const transition = useNumericTransition(value, continuous);
  return (
    <Animated.Text
      accessible={false}
      {...textScaling.cameraValue}
      maxFontSizeMultiplier={1.25}
      adjustsFontSizeToFit
      numberOfLines={1}
      style={[styles.value, large && styles.large, transition]}
    >
      {zoomLabel(value)}
    </Animated.Text>
  );
}

const styles = StyleSheet.create({
  value: {
    ...typography.cameraValue,
    color: colors.control.active,
    textAlign: 'center',
    width: '100%',
  },
  large: { fontSize: typography.screenTitle.fontSize },
});
