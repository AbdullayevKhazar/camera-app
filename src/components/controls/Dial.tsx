import { memo, useLayoutEffect, useRef, useState } from 'react';
import { dialUpdates } from './dialUpdates';
import { Animated, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppText } from '../ui/AppText';
import { colors } from '@/theme/tokens';

function valueLabel(label: string, value: number) {
  if (label === 'Intensity') return Math.round(value * 100) + '%';
  if (label === 'ISO' || label === 'Kelvin')
    return Math.round(value) + (label === 'Kelvin' ? ' K' : '');
  if (label === 'Shutter ms')
    return value < 1 ? value.toFixed(2) + ' ms' : value.toFixed(1) + ' ms';
  return (value > 0 && label === 'EV' ? '+' : '') + value.toFixed(2);
}
type Props = {
  label: string;
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  confirmedValue?: boolean;
  change: (v: number) => void | Promise<unknown>;
};
export const Dial = memo(function Dial({
  label,
  value,
  min,
  max,
  change,
  disabled = false,
  confirmedValue = false,
}: Props) {
  const start = useRef(0);
  const lastTick = useRef(0);
  const gesture = useRef<ReturnType<typeof dialUpdates> | null>(null);
  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const [position] = useState(
    () => new Animated.Value(200 - 400 * ratio, { useNativeDriver: true }),
  );
  const display = valueLabel(label, value);
  // Release may be rejected or clamp to the value we already showed. In
  // that case there is no new React value to reset the animated position.
  function endFeedback() {
    if (confirmedValue) position.setValue(200 - 400 * ratio);
  }
  useLayoutEffect(
    () => () => {
      gesture.current?.cancel();
      gesture.current = null;
    },
    [label, min, max, change, disabled],
  );
  useLayoutEffect(() => {
    if (!gesture.current) position.setValue(200 - 400 * ratio);
  }, [position, ratio, label, min, max, change, disabled]);

  function feedback(x: number) {
    const v = Math.max(0, Math.min(1, x));
    position.setValue(200 - 400 * v);
    const tick = Math.round(v * 10);
    if (tick !== lastTick.current) {
      lastTick.current = tick;
      void Haptics.selectionAsync();
    }
    return min + v * (max - min);
  }
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: display }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      accessibilityState={{ disabled }}
      onAccessibilityAction={(e) => {
        if (!disabled) {
          void change(feedback(ratio + (e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05)));
          endFeedback();
        }
      }}
      style={styles.dial}
      onStartShouldSetResponder={() => !disabled}
      onResponderGrant={(e) => {
        gesture.current?.cancel();
        gesture.current = dialUpdates(value, change);
        start.current = e.nativeEvent.pageX + ratio * 400;
        lastTick.current = Math.round(ratio * 10);
      }}
      onResponderMove={(e) => {
        const x = e.nativeEvent.pageX;
        if (Number.isFinite(x)) gesture.current?.move(feedback((start.current - x) / 400));
      }}
      onResponderRelease={(e) => {
        const x = e.nativeEvent.pageX;
        gesture.current?.finish(
          Number.isFinite(x) ? feedback((start.current - x) / 400) : undefined,
        );
        gesture.current = null;
        endFeedback();
      }}
      onResponderTerminate={() => {
        gesture.current?.finish();
        gesture.current = null;
        endFeedback();
      }}
    >
      <AppText numberOfLines={1} maxFontSizeMultiplier={1.2} variant="control" style={styles.text}>
        {label === 'Shutter ms' ? 'Shutter' : label}{' '}
        <AppText variant="control" tone="accent">
          {display}
        </AppText>
      </AppText>
      <View style={styles.window}>
        <Animated.View style={[styles.ticks, { transform: [{ translateX: position }] }]}>
          {ticks}
        </Animated.View>
        <View style={styles.pointer} />
      </View>
    </View>
  );
});
const styles = StyleSheet.create({
  dial: { height: 46, alignItems: 'center', justifyContent: 'center', gap: 3 },
  text: { fontVariant: ['tabular-nums'] },
  window: {
    width: '100%',
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ticks: { flexDirection: 'row', gap: 4, alignItems: 'center', width: 401 },
  tick: { width: 1, height: 6, backgroundColor: colors.divider },
  major: { height: 12, backgroundColor: colors.secondary },
  pointer: {
    position: 'absolute',
    width: 3,
    height: 18,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
});

const ticks = Array.from({ length: 81 }, (_, i) => (
  <View key={i} style={[styles.tick, i % 5 === 0 && styles.major]} />
));
