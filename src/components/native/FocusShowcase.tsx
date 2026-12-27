import { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { GlassSelectableButton } from '@/components/glass/GlassButtons';
import { ReduceMotion } from '@/components/glass/useGlassCapabilities';
import { Screen } from '@/components/ui/Screen';
import { createCameraValues } from '@/features/camera/cameraValues';
import { CameraFocusOverlay } from '@/features/camera/focus/CameraFocusOverlay';
import type { FocusConfig, LockControl } from '@/features/camera/focus/useFocusInteraction';
import { colors, sizes, spacing, typography } from '@/theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const landscape = require('./fronalpstock.jpg');
const modes = ['Full', 'Focus only', 'Partial lock', 'Unsupported'] as const;
type Mode = (typeof modes)[number];

function Example({ mode }: { mode: Mode }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [held, setHeld] = useState(false);
  const [values] = useState(createCameraValues);
  const config = useMemo<FocusConfig | undefined>(
    () =>
      mode === 'Unsupported'
        ? undefined
        : {
            streams: [size],
            landscape: true,
            recording: false,
            exposure:
              mode === 'Focus only'
                ? undefined
                : {
                    limits: [-2, 3, 0],
                    values,
                    adjust: async (key, value) => {
                      values.setManual(key, value);
                      return true;
                    },
                  },
          },
    [size, mode, values],
  );
  const lock = useMemo<LockControl | undefined>(
    () =>
      mode === 'Full' || mode === 'Partial lock'
        ? {
            focus: held,
            exposure: held && mode === 'Full',
            request: (p) => setHeld(!!p),
          }
        : undefined,
    [mode, held],
  );
  return (
    <View
      style={styles.stage}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setSize({ width, height });
        setHeld(false);
      }}
    >
      <CameraFocusOverlay config={config} lock={lock}>
        <Image
          source={landscape}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      </CameraFocusOverlay>
    </View>
  );
}

export default function FocusShowcase() {
  const [mode, setMode] = useState<Mode>('Full');
  const [reduce, setReduce] = useState(false);
  return (
    <ReduceMotion.Provider value={reduce}>
      <Screen>
        <View style={styles.row}>
          <Text accessibilityRole="header" style={styles.title}>
            Focus · simulation
          </Text>
          <Text style={styles.text}>Reduce motion</Text>
          <Switch accessibilityLabel="Reduce motion" value={reduce} onValueChange={setReduce} />
        </View>
        <Example key={mode} mode={mode} />
        <View>
          <ScrollView
            horizontal
            contentContainerStyle={styles.row}
            showsHorizontalScrollIndicator={false}
          >
            {modes.map((name) => (
              <GlassSelectableButton
                key={name}
                label={name}
                selected={name === mode}
                onPress={() => setMode(name)}
              />
            ))}
          </ScrollView>
        </View>
        <Text style={[styles.text, styles.hint]}>
          {mode === 'Full'
            ? 'Tap near an edge, then drag the sun. Hold to lock and tap to unlock. Move or add a finger to cancel.'
            : mode === 'Focus only'
              ? 'Tap to mark a point. Exposure and lock are unavailable.'
              : mode === 'Partial lock'
                ? 'Hold to simulate focus lock alone. The combined lock indicator must stay hidden.'
                : 'This profile has no point focus, exposure compensation or lock.'}
        </Text>
      </Screen>
    </ReduceMotion.Provider>
  );
}
const styles = StyleSheet.create({
  stage: { flex: 1, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sizes.minimumTarget,
    gap: spacing[8],
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[4],
  },
  title: { flex: 1, ...typography.sectionTitle, color: colors.text.primary },
  text: { ...typography.control, color: colors.text.secondary, flexShrink: 1 },
  hint: { paddingHorizontal: spacing[12], paddingVertical: spacing[4] },
});
