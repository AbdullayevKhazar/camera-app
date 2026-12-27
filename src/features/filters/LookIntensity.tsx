import { Host, Slider } from '@expo/ui/swift-ui';
import { accessibilityLabel, disabled as disable, frame, tint } from '@expo/ui/swift-ui/modifiers';
import { memo, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { dialUpdates } from '@/components/controls/dialUpdates';
import { colors, sizes, typography } from '@/theme';
import type { CameraValues } from '../camera/cameraValues';

export const LookIntensity = memo(function LookIntensity({
  values,
  disabled,
}: {
  values: CameraValues;
  disabled: boolean;
}) {
  const mix = useSyncExternalStore(values.subscribe, values.mix);
  const gesture = useRef<ReturnType<typeof dialUpdates> | undefined>(undefined);
  useLayoutEffect(
    () => () => {
      gesture.current?.finish();
      gesture.current = undefined;
    },
    [disabled, values],
  );
  return (
    <>
      <Host colorScheme="dark" style={styles.host}>
        <Slider
          min={0}
          max={100}
          step={1}
          value={Math.round(mix * 100)}
          modifiers={[
            frame({ minHeight: sizes.minimumTarget }),
            tint(colors.control.active),
            accessibilityLabel('Look intensity'),
            disable(disabled),
          ]}
          onEditingChanged={(moving) => {
            if (disabled) return;
            if (moving) {
              gesture.current ??= dialUpdates(values.mix(), values.setMix);
            } else {
              gesture.current?.finish();
              gesture.current = undefined;
            }
          }}
          onValueChange={(percent) => {
            if (disabled || !Number.isFinite(percent)) return;
            const next = percent / 100;
            if (gesture.current) gesture.current.move(next);
            else values.setMix(next); // VoiceOver and final events after release.
          }}
        />
      </Host>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reset intensity to full"
        accessibilityValue={{ text: Math.round(mix * 100) + '%' }}
        disabled={disabled || mix === 1}
        onPress={() => values.setMix(1)}
        style={styles.reset}
      >
        <Text style={styles.value} numberOfLines={1} maxFontSizeMultiplier={1.2}>
          {Math.round(mix * 100)}%
        </Text>
      </Pressable>
    </>
  );
});

const styles = StyleSheet.create({
  host: { flex: 1, height: sizes.minimumTarget },
  reset: {
    minWidth: sizes.minimumTarget,
    minHeight: sizes.minimumTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: { ...typography.cameraValue, color: colors.text.primary },
});
