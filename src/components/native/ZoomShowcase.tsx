import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { dialUpdates } from '@/components/controls/dialUpdates';
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import { GlassSelectableButton } from '@/components/glass/GlassButtons';
import { Screen } from '@/components/ui/Screen';
import { CameraZoomControl } from '@/features/camera/zoom/CameraZoomControl';
import {
  displayZoom,
  nativeZoom,
  pinchZoom,
  zoomRange,
  type ZoomCapabilities,
  type ZoomOrigin,
  type ZoomSource,
} from '@/features/camera/zoom/zoom';
import { colors, spacing, typography, sizes } from '@/theme';

const profiles = {
  Rear: { min: 1, max: 20, multiplier: 0.5, optical: [1, 2, 6], ramp: true, duringRecording: true },
  Tele: {
    min: 1,
    max: 24,
    multiplier: 0.5,
    optical: [1, 2, 10],
    ramp: true,
    duringRecording: true,
  },
  Front: { min: 1, max: 3, multiplier: 1, optical: [1], ramp: false, duringRecording: false },
  Fixed: { min: 1, max: 1, multiplier: 1, optical: [1], ramp: false, duringRecording: false },
} satisfies Record<string, ZoomCapabilities>;

function simulator(capabilities: ZoomCapabilities) {
  let value = 1 / capabilities.multiplier;
  const subscribers = new Set<(origin: ZoomOrigin) => void>();
  function publish(next: number, origin: ZoomOrigin) {
    value = next;
    subscribers.forEach((listener) => listener(origin));
  }
  const source: ZoomSource = {
    capabilities,
    read: () => value,
    subscribe: (listener) => {
      subscribers.add(listener);
      return () => subscribers.delete(listener);
    },
    request: (factor, kind) => publish(factor, kind === 'drag' ? 'drag' : 'preset'),
  };
  return { source, pinch: (factor: number) => publish(factor, 'pinch') };
}

function separation(event: GestureResponderEvent) {
  const [a, b] = event.nativeEvent.touches;
  return a && b ? Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY) : 0;
}

function PinchPad({
  simulation,
  disabled,
}: {
  simulation: ReturnType<typeof simulator>;
  disabled: boolean;
}) {
  const { source, pinch } = simulation;
  const range = zoomRange(source.capabilities);
  const start = useRef<{
    distance: number;
    value: number;
    updates: ReturnType<typeof dialUpdates>;
  } | null>(null);
  useLayoutEffect(
    () => () => {
      start.current?.updates.cancel();
      start.current = null;
    },
    [simulation, disabled],
  );
  function finish() {
    start.current?.updates.finish();
    start.current = null;
  }
  if (!range)
    return (
      <View style={styles.pad}>
        <Text style={styles.hint}>Fixed lens · zoom unavailable</Text>
      </View>
    );
  return (
    <View
      style={styles.pad}
      onStartShouldSetResponder={(event) => !disabled && separation(event) > 0}
      onMoveShouldSetResponder={(event) => !disabled && separation(event) > 0}
      onResponderGrant={(event) => {
        const initial = source.read();
        start.current = {
          distance: separation(event),
          value: displayZoom(range, initial),
          updates: dialUpdates(initial, pinch),
        };
      }}
      onResponderMove={(event) => {
        const distance = separation(event);
        if (!disabled && distance && start.current) {
          start.current.updates.move(
            nativeZoom(
              range,
              pinchZoom(range, start.current.value, distance / start.current.distance),
            ),
          );
        }
      }}
      onResponderRelease={finish}
      onResponderTerminate={finish}
    >
      <Text style={styles.hint}>
        {disabled ? 'Zoom locked while recording' : 'Pinch here to simulate viewfinder zoom'}
      </Text>
    </View>
  );
}

export default function ZoomShowcase() {
  const [profile, setProfile] = useState<keyof typeof profiles>('Rear');
  const [recording, setRecording] = useState(false);
  const simulation = useMemo(() => simulator(profiles[profile]), [profile]);
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.content} bounces={false}>
        <Text accessibilityRole="header" style={styles.heading}>
          Zoom · simulated cameras
        </Text>
        <View style={styles.row}>
          {(Object.keys(profiles) as (keyof typeof profiles)[]).map((name) => (
            <GlassSelectableButton
              key={name}
              label={name}
              selected={name === profile}
              onPress={() => setProfile(name)}
            />
          ))}
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Recording</Text>
          <Switch
            accessibilityLabel="Simulate recording"
            value={recording}
            onValueChange={setRecording}
          />
        </View>
        <PinchPad
          key={profile}
          simulation={simulation}
          disabled={recording && !profiles[profile].duringRecording}
        />
        <CameraZoomControl source={simulation.source} recording={recording} />
        <Text style={styles.hint}>
          Hold a preset and drag left or right. Add a second finger to finish early. A dash marks
          digital presets.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: sizes.screenHorizontalPadding, gap: spacing[16], flexGrow: 1 },
  heading: { ...typography.screenTitle, color: colors.text.primary },
  label: { ...typography.control, color: colors.text.primary },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing[6],
  },
  pad: {
    minHeight: sizes.minimumTarget * 5,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface.base,
  },
  hint: {
    ...typography.body,
    color: colors.text.secondary,
    textAlign: 'center',
    paddingHorizontal: spacing[12],
  },
});
