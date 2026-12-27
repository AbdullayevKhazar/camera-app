import { useCallback, useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraShutterButton } from '@/components/controls/CameraShutterButton';
import { GlassSelectableButton } from '@/components/glass/GlassButtons';
import { GlassSegmentedControl } from '@/components/glass/GlassSegmentedControl';
import { GlassPanel } from '@/components/glass/GlassSurfaces';
import { useMotionPreference } from '@/components/glass/useGlassCapabilities';
import { CameraLayout } from '@/features/camera/CameraLayout';
import { createCameraValues } from '@/features/camera/cameraValues';
import { GalleryShortcut } from '@/features/camera/GalleryShortcut';
import { SaveRecovery } from '@/features/camera/SaveRecovery';
import { copy, recordingReadout, type CaptureActivity } from '@/features/camera/recordingUI';
import { colors, spacing, typography } from '@/theme';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const landscape = require('./fronalpstock.jpg');
const scenes = [
  'Idle',
  'Starting',
  'Recording',
  'Long take',
  'Stopping',
  'Finalizing',
  'Saving',
  'Saved',
  'Save failed',
  'Interrupted',
  'Low storage',
  'No microphone',
  'Failed',
] as const;
type Scene = (typeof scenes)[number];
const next: Partial<Record<Scene, Scene>> = {
  Starting: 'Recording',
  Stopping: 'Finalizing',
  Finalizing: 'Saving',
  Saving: 'Saved',
  Saved: 'Idle',
};
const warnings: Partial<Record<Scene, string>> = {
  'Low storage': copy.storage,
  Interrupted: copy.interrupted,
  'No microphone': copy.microphone,
  Failed: copy.failure,
};
const format = '3840×2160 · 30';

export default function RecordingShowcase() {
  const [scene, setScene] = useState<Scene>('Idle');
  const [start, setStart] = useState(0);
  const [values] = useState(createCameraValues);
  const reduced = useMotionPreference();
  const inset = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const dismiss = useCallback(() => setScene('Idle'), []);
  const select = useCallback((name: Scene) => {
    if (name === 'Recording' || name === 'Long take')
      setStart(performance.now() - (name === 'Long take' ? 3723000 : 0));
    setScene(name);
  }, []);
  useEffect(() => {
    const to = next[scene];
    if (!to) return;
    const timer = setTimeout(() => select(to), scene === 'Saved' ? 1500 : 850);
    return () => clearTimeout(timer);
  }, [scene, select]);
  const activity: CaptureActivity =
    scene === 'Starting'
      ? { command: 'start' }
      : scene === 'Recording' || scene === 'Long take'
        ? { startedAt: start }
        : scene === 'Stopping' || scene === 'Finalizing'
          ? { startedAt: start, command: scene === 'Stopping' ? 'stop' : 'finish' }
          : {};
  const readout = recordingReadout(activity, true, scene === 'Saving');
  const notice = warnings[scene];
  const recording = activity.startedAt !== undefined;
  return (
    <View style={styles.screen}>
      <CameraLayout
        preview={<Image source={landscape} style={StyleSheet.absoluteFill} resizeMode="cover" />}
        topControls={{
          ready: true,
          readout,
          notice: notice ? { message: notice } : undefined,
          dismissNotice: dismiss,
          flash: false,
          torch: false,
          video: true,
          mode: 'SDR',
          caps: { formats: [format], torch: true },
          pro: false,
          format,
          values,
          compare: false,
          disabled: true,
          loading: false,
          saved: scene === 'Saved',
          look: '',
          onFlash: dismiss,
          onTorch: dismiss,
          toggleSettings: dismiss,
          selectFormat: async () => {},
          setVideoMode: dismiss,
        }}
        looks={null}
        compare={null}
        lenses={null}
        flip={null}
        mode={
          <GlassSegmentedControl
            accessibilityLabel="Capture mode"
            value="video"
            options={[
              { label: 'PHOTO', value: 'photo', disabled: true },
              { label: 'VIDEO', value: 'video', disabled: true },
            ]}
            onValueChange={dismiss}
          />
        }
        shutter={
          <CameraShutterButton
            reduced={reduced}
            busy={!!activity.command || scene === 'Saving'}
            recording={recording}
            video
            disabled={false}
            onPress={() => select(recording ? 'Stopping' : 'Starting')}
          />
        }
        gallery={
          <GalleryShortcut disabled lastSaved={scene === 'Saved' ? 'example.mov' : undefined} />
        }
        panelOpen={false}
        panelDisabled
        dismiss={dismiss}
      >
        {null}
      </CameraLayout>
      <View
        style={[
          styles.picker,
          {
            top: inset.top + (height - inset.top - inset.bottom) * 0.42,
            left: inset.left + spacing[12],
            right: inset.right + spacing[12],
          },
        ]}
      >
        <GlassPanel gap={0} padding={4}>
          <Text style={styles.heading}>Recording simulation · {scene}</Text>
          <ScrollView
            horizontal
            contentContainerStyle={styles.options}
            showsHorizontalScrollIndicator={false}
          >
            {scenes.map((name) => (
              <GlassSelectableButton
                key={name}
                label={name}
                selected={scene === name}
                onPress={() => select(name)}
              />
            ))}
          </ScrollView>
        </GlassPanel>
      </View>
      <SaveRecovery
        reason={scene === 'Save failed' ? 'save' : undefined}
        busy={false}
        retry={() => select('Saving')}
        discard={dismiss}
        settings={dismiss}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1 },
  picker: { position: 'absolute' },
  heading: { ...typography.control, color: colors.text.primary, textAlign: 'center' },
  options: { gap: spacing[4] },
});
