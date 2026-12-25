import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';

type Props = { busy: boolean; disabled: boolean; onPress: () => void };

export function Shutter({ busy, disabled, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Take photo"
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={styles.ring}
    >
      {({ pressed }) =>
        busy ? (
          <ActivityIndicator color={colors.accent} />
        ) : (
          <View style={[styles.disc, (disabled || pressed) && styles.dim]} />
        )
      }
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ring: {
    height: 76,
    width: 76,
    borderRadius: 38,
    borderWidth: 3,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: { width: 62, height: 62, borderRadius: 31, backgroundColor: colors.primary },
  dim: { opacity: 0.4 },
});
