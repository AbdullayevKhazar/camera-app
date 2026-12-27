import { useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { CameraShutterButton } from '@/components/controls/CameraShutterButton';
import { GlassButton, GlassSelectableButton } from '@/components/glass/GlassButtons';
import { GlassPanel } from '@/components/glass/GlassSurfaces';
import { ReduceMotion, useMotionPreference } from '@/components/glass/useGlassCapabilities';
import { Screen } from '@/components/ui/Screen';
import { colors, spacing, typography } from '@/theme';

const scenes = [
  'Photo',
  'Video',
  'Starting',
  'Recording',
  'Stopping',
  'Processing',
  'Disabled',
] as const;
type Scene = (typeof scenes)[number];

// Manual confirmations keep each transient state available for inspection
// without camera access, background timers or delayed production commands.
export default function ShutterShowcase() {
  const [scene, setScene] = useState<Scene>('Photo');
  const [count, setCount] = useState(0);
  const [message, setMessage] = useState('');
  const [reduce, setReduce] = useState(false);
  const system = useMotionPreference();
  const recording = scene === 'Recording' || scene === 'Stopping';
  const video = recording || scene === 'Video' || scene === 'Starting';
  const busy = scene === 'Starting' || scene === 'Stopping' || scene === 'Processing';

  function choose(next: Scene, notice = '') {
    setScene(next);
    setMessage(notice);
  }
  function press() {
    setCount((previous) => previous + 1);
    choose(recording ? 'Stopping' : video ? 'Starting' : 'Processing');
  }

  return (
    <ReduceMotion.Provider value={reduce}>
      <Screen>
        <ScrollView contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>
            Camera shutter
          </Text>
          <View style={styles.stage}>
            <CameraShutterButton
              video={video}
              recording={recording}
              busy={busy}
              disabled={scene === 'Disabled'}
              reduced={system || reduce}
              onPress={press}
            />
            <Text style={styles.value}>
              {scene} · {count} actions
            </Text>
            <Text style={styles.caption}>
              {message || 'Tap the shutter or select a state below.'}
            </Text>
          </View>
          <GlassPanel>
            <View style={styles.row}>
              {scenes.map((item) => (
                <GlassSelectableButton
                  key={item}
                  label={item}
                  selected={item === scene}
                  onPress={() => choose(item)}
                />
              ))}
            </View>
            <View style={styles.row}>
              <GlassButton
                label="Confirm"
                disabled={!busy}
                onPress={() =>
                  choose(scene === 'Starting' ? 'Recording' : video ? 'Video' : 'Photo')
                }
              />
              <GlassButton
                label="Fail"
                disabled={!busy}
                onPress={() => choose(video ? 'Video' : 'Photo', 'Operation failed. Try again.')}
              />
              <GlassButton
                label="Interrupt"
                disabled={!video || scene === 'Video'}
                onPress={() => choose('Video', 'Recording interrupted.')}
              />
            </View>
            <View style={styles.row}>
              <GlassButton label="Switch mode" onPress={() => choose(video ? 'Photo' : 'Video')} />
              <Text style={styles.value}>Reduce Motion</Text>
              <Switch
                accessibilityLabel="Reduce Motion"
                value={system || reduce}
                disabled={system}
                onValueChange={setReduce}
              />
            </View>
          </GlassPanel>
        </ScrollView>
      </Screen>
    </ReduceMotion.Provider>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing[16], gap: spacing[16], flexGrow: 1 },
  title: { ...typography.screenTitle, color: colors.text.primary },
  stage: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing[24],
    gap: spacing[16],
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing[6],
  },
  value: { ...typography.cameraValue, color: colors.text.primary },
  caption: { ...typography.control, color: colors.text.secondary, textAlign: 'center' },
});
