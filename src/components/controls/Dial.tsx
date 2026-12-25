import { useRef } from 'react';
import { View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AppText } from '../ui/AppText';
import { colors } from '@/theme/tokens';
export function Dial({
  label,
  value,
  min,
  max,
  change,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  change: (v: number) => void;
}) {
  const start = useRef(0);
  const ratio = (value - min) / (max - min);
  function update(x: number) {
    const v = Math.min(1, Math.max(0, x));
    if (Math.round(v * 10) !== Math.round(ratio * 10)) void Haptics.selectionAsync();
    change(min + v * (max - min));
  }
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: String(value.toFixed(2)) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) =>
        update(ratio + (e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05))
      }
      style={{ height: 56, alignItems: 'center', overflow: 'hidden' }}
      onStartShouldSetResponder={() => true}
      onResponderGrant={(e) => {
        start.current = e.nativeEvent.pageX - ratio * 260;
      }}
      onResponderMove={(e) => update((e.nativeEvent.pageX - start.current) / 260)}
    >
      <AppText variant="body" tone="accent">
        {label} {label === 'Intensity' ? Math.round(value * 100) + '%' : value.toFixed(2)}
      </AppText>
      <View
        style={{ flexDirection: 'row', gap: 7, transform: [{ translateX: 200 - 400 * ratio }] }}
      >
        {Array.from({ length: 51 }, (_, i) => (
          <View
            key={i}
            style={{
              width: 1,
              marginTop: 8,
              height: i % 5 ? 10 : 20,
              backgroundColor: i === Math.round(ratio * 50) ? colors.accent : colors.secondary,
            }}
          />
        ))}
      </View>
    </View>
  );
}
