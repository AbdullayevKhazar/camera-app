import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Camera, useCameraDevice, usePhotoOutput } from 'react-native-vision-camera';

import { Shutter } from '@/components/controls/Shutter';
import { Action } from '@/components/ui/Action';
import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { usePhotoCapture } from '@/features/capture/usePhotoCapture';
import { colors, spacing } from '@/theme/tokens';
import { openSettings } from './openSettings';

export function CameraScreen() {
  const back = useCameraDevice('back');
  const front = useCameraDevice('front');
  const [useFront, setUseFront] = useState(false);
  const device = useFront ? (front ?? back) : (back ?? front);
  const output = usePhotoOutput({ qualityPrioritization: 'quality' });
  const { busy, saved, pending, captureOrRetry, discard } = usePhotoCapture(output);
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [configuredId, setConfiguredId] = useState<string>();
  const [streaming, setStreaming] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = foreground && !pending && !failed;
  const ready = !!device && active && !interrupted && streaming && device.id === configuredId;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!active || ready || interrupted || busy) return;
    // Discovery and initial stream setup are asynchronous, including on devices with no camera.
    const timer = setTimeout(() => setFailed(true), 10000);
    return () => clearTimeout(timer);
  }, [active, ready, interrupted, busy]);

  function restart(switchDevice: boolean) {
    setFailed(false);
    setInterrupted(false);
    setConfiguredId(undefined);
    // Flipping reconfigures the existing preview. Recovery mounts a fresh one.
    if (failed || pending) setStreaming(false);
    if (switchDevice) setUseFront(!useFront);
  }

  const flip = back && front && (
    <Action
      label="Flip"
      accessibilityLabel={useFront ? 'Switch to rear camera' : 'Switch to front camera'}
      onPress={() => restart(true)}
      disabled={busy || (!ready && !failed)}
    />
  );

  if (pending) {
    const needsAccess = pending.reason === 'permission';
    return (
      <Screen>
        <ScrollView contentContainerStyle={styles.notice}>
          <AppText variant="action">Photo not saved</AppText>
          <AppText variant="body" tone="secondary" style={styles.center}>
            {needsAccess
              ? 'Allow this app to add photos in Settings, then retry saving.'
              : 'Check available storage, then retry saving.'}
          </AppText>
          {needsAccess && <Action label="Open Settings" onPress={openSettings} disabled={busy} />}
          <Action
            label="Retry save"
            onPress={() => {
              restart(false);
              void captureOrRetry();
            }}
            disabled={busy}
          />
          <Action
            label="Discard photo"
            onPress={() => {
              restart(false);
              discard();
            }}
            disabled={busy}
          />
        </ScrollView>
      </Screen>
    );
  }

  if (failed) {
    return (
      <Screen>
        <ScrollView contentContainerStyle={styles.notice}>
          <AppText variant="body" style={styles.center}>
            {device ? 'Could not start the camera.' : 'No camera available.'}
          </AppText>
          <Action label="Try again" onPress={() => restart(false)} disabled={busy} />
          {flip}
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={[styles.layout, landscape && styles.row]}>
        <View style={styles.preview}>
          {device && (
            <Camera
              style={StyleSheet.absoluteFill}
              device={device}
              outputs={[output]}
              resizeMode="contain"
              orientationSource="device"
              isActive={active}
              enableNativeZoomGesture={device.maxZoom > device.minZoom}
              enableNativeTapToFocusGesture={device.supportsFocusMetering}
              onConfigured={() => setConfiguredId(device.id)}
              onPreviewStarted={() => setStreaming(true)}
              onPreviewStopped={() => setStreaming(false)}
              onInterruptionStarted={() => setInterrupted(true)}
              onInterruptionEnded={() => setInterrupted(false)}
              onError={(error) => {
                if (__DEV__) console.warn('Camera session failed', error.message);
                setFailed(true);
              }}
            />
          )}
          {!ready && (
            <View style={[StyleSheet.absoluteFill, styles.cover]}>
              {interrupted ? (
                <AppText variant="body">Camera interrupted</AppText>
              ) : (
                <ActivityIndicator color={colors.primary} />
              )}
            </View>
          )}
          {saved && foreground && (
            <View pointerEvents="none" style={styles.saved}>
              <AppText variant="action" tone="accent">
                Saved to Photos
              </AppText>
            </View>
          )}
        </View>
        <View style={[styles.controls, !landscape && styles.row]}>
          <View style={styles.side} />
          <Shutter disabled={!ready} busy={busy} onPress={captureOrRetry} />
          <View style={styles.side}>{flip}</View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  layout: { flex: 1 },
  row: { flexDirection: 'row' },
  preview: { flex: 1, alignItems: 'center', overflow: 'hidden' },
  cover: {
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saved: {
    position: 'absolute',
    bottom: spacing.md,
    backgroundColor: colors.background,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 20,
  },
  controls: { alignItems: 'center', padding: spacing.md, gap: spacing.sm },
  side: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  notice: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  center: { textAlign: 'center' },
});
