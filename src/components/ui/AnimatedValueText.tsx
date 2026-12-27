import { memo } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { colors, textScaling, typography } from '@/theme';
import { useNumericTransition } from '../motion/useMotion';

type Props = {
  /** Numeric comparison key, including for formatted fractions and signed EV. */
  value: number;
  text?: string;
  /** Widest expected formatted string, measured with the current Dynamic Type size. */
  reserve: string;
  continuous?: boolean;
  accessibilityLabel?: string;
};

export const AnimatedValueText = memo(function AnimatedValueText({
  value,
  text = String(value),
  reserve,
  continuous = false,
  accessibilityLabel,
}: Props) {
  const transition = useNumericTransition(value, continuous);
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? text}
      style={styles.slot}
    >
      <Text
        accessible={false}
        aria-hidden
        {...textScaling.cameraValue}
        numberOfLines={1}
        style={[styles.value, styles.measure]}
      >
        {reserve}
      </Text>
      <Animated.Text
        accessible={false}
        aria-hidden
        {...textScaling.cameraValue}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[styles.value, styles.readout, transition]}
      >
        {text}
      </Animated.Text>
    </View>
  );
});

const styles = StyleSheet.create({
  slot: { alignSelf: 'center', justifyContent: 'center', maxWidth: '100%' },
  value: { ...typography.cameraValue, color: colors.text.primary, textAlign: 'center' },
  measure: { opacity: 0 },
  readout: { position: 'absolute', left: 0, right: 0 },
});
