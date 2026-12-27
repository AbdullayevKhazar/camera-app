import { memo, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SymbolView } from 'expo-symbols';
import { useGlassCapabilities, useMotionPreference } from '@/components/glass/useGlassCapabilities';
import { usePanelTransition } from '@/components/motion/useMotion';
import { playTransition } from '@/components/motion/transitions';
import { colors, motion, radius, sizes, spacing, textScaling, typography } from '@/theme';
import { recordingTime } from './cameraFormats';
import { copy, elapsedSeconds, recordingClock, type RecordingReadout } from './recordingUI';

// All peripheral controls share a native opacity channel. They remain in
// their original layout slots and lose hit testing immediately on hide.
export function useRecordingFade(hidden: boolean) {
  const reduced = useMotionPreference();
  const [opacity] = useState(() => new Animated.Value(hidden ? 0 : 1));
  useLayoutEffect(() => {
    const toValue = hidden ? 0 : 1;
    if (reduced) {
      opacity.setValue(toValue);
      return;
    }
    return playTransition(
      Animated.timing(opacity, {
        toValue,
        duration: motion.duration.normal,
        isInteraction: false,
        useNativeDriver: true,
      }),
    );
  }, [hidden, reduced, opacity]);
  return useMemo(() => ({ opacity, hidden }), [opacity, hidden]);
}

export const CameraRecordingIndicator = memo(function CameraRecordingIndicator({
  startedAt,
}: {
  startedAt: number;
}) {
  const [elapsed, setElapsed] = useState(() => elapsedSeconds(startedAt, performance.now()));
  useEffect(() => recordingClock(startedAt, setElapsed), [startedAt]);
  const time = recordingTime(elapsed);
  return (
    <>
      <View style={styles.dot} />
      <Text
        {...textScaling.recordingTimer}
        accessibilityLabel={copy.recording + ', ' + time}
        adjustsFontSizeToFit
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
        style={styles.time}
      >
        {time}
      </Text>
    </>
  );
});

export function RecordingStatus({
  readout,
  format,
}: {
  readout: RecordingReadout;
  format: { label: string; fps?: number };
}) {
  const { reduceMotion, reduceTransparency } = useGlassCapabilities();
  const entrance = usePanelTransition(true);
  const surface = {
    backgroundColor: reduceTransparency ? colors.glass.opaque : colors.recording.background,
  };
  const live = readout.kind === 'recording';
  return (
    <Animated.View pointerEvents="none" style={[styles.status, entrance.style]}>
      <View style={[styles.pill, surface]}>
        {readout.kind === 'recording' ? (
          <CameraRecordingIndicator startedAt={readout.startedAt} />
        ) : (
          <>
            {!reduceMotion && <ActivityIndicator size="small" color={colors.text.primary} />}
            <Text
              {...textScaling.control}
              accessibilityRole="text"
              numberOfLines={1}
              adjustsFontSizeToFit
              style={styles.progress}
            >
              {copy[readout.kind]}
            </Text>
          </>
        )}
      </View>
      {live && format.fps !== undefined && (
        <View style={styles.formatSlot}>
          <View
            accessible
            accessibilityLabel={format.label + ', ' + format.fps + ' FPS'}
            style={[styles.format, surface]}
          >
            <Text
              style={styles.formatName}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
            >
              {format.label}
            </Text>
            <Text
              style={styles.rate}
              numberOfLines={1}
              adjustsFontSizeToFit
              maxFontSizeMultiplier={1.2}
            >
              {format.fps} FPS
            </Text>
          </View>
        </View>
      )}
    </Animated.View>
  );
}

export type Notice = { message: string };
export function RecordingWarning({
  notice,
  dismiss,
  top,
}: {
  notice: Notice;
  dismiss: () => void;
  top: number;
}) {
  const { reduceTransparency } = useGlassCapabilities();
  const entrance = usePanelTransition(true);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(notice.message);
    const timeout = setTimeout(dismiss, 6500);
    return () => clearTimeout(timeout);
  }, [notice, dismiss]);
  return (
    <Animated.View pointerEvents="box-none" style={[styles.warningSlot, { top }, entrance.style]}>
      <Pressable
        onPress={dismiss}
        accessibilityRole="button"
        accessibilityLabel={notice.message}
        accessibilityHint={copy.dismiss}
        style={[
          styles.warning,
          { backgroundColor: reduceTransparency ? colors.glass.opaque : colors.overlay.scrim },
        ]}
      >
        <SymbolView
          name="exclamationmark.triangle.fill"
          size={sizes.icon.small}
          tintColor={colors.control.active}
        />
        <Text
          {...textScaling.control}
          numberOfLines={3}
          maxFontSizeMultiplier={1.4}
          style={styles.progress}
        >
          {notice.message}
        </Text>
        <SymbolView name="xmark" size={sizes.icon.small} tintColor={colors.icon.secondary} />
      </Pressable>
    </Animated.View>
  );
}

const width = sizes.minimumTarget * 3 + spacing[12];
const styles = StyleSheet.create({
  status: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  pill: {
    height: sizes.button.small,
    width,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[8],
    paddingHorizontal: spacing[12],
  },
  time: { ...typography.recordingTimer, color: colors.recording.timer, flexShrink: 1 },
  progress: { ...typography.control, flexShrink: 1, color: colors.text.primary },
  dot: {
    width: spacing[8],
    height: spacing[8],
    borderRadius: radius.pill,
    backgroundColor: colors.recording.active,
  },
  formatSlot: {
    position: 'absolute',
    left: '50%',
    marginLeft: width / 2 + spacing[8],
    right: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  format: {
    maxWidth: '100%',
    paddingHorizontal: spacing[8],
    paddingVertical: spacing[4],
    alignItems: 'center',
    borderRadius: radius[12],
  },
  formatName: { ...typography.cameraValue, color: colors.text.primary },
  rate: { ...typography.metadata, color: colors.overlay.secondary, fontVariant: ['tabular-nums'] },
  warningSlot: {
    position: 'absolute',
    left: spacing[16],
    right: spacing[16],
    alignItems: 'center',
  },
  warning: {
    flexDirection: 'row',
    maxWidth: sizes.minimumTarget * 9,
    minHeight: sizes.minimumTarget,
    alignItems: 'center',
    gap: spacing[8],
    paddingHorizontal: spacing[12],
    paddingVertical: spacing[8],
    borderRadius: radius[16],
  },
});
