import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
} from 'react-native';
import { colors, shutter } from '@/theme';
import { cameraFeedback, haptics } from '@/utilities/haptics';
import { createShutterGate, shutterState, type ShutterState } from './shutterState';
import { useShutterMotion } from './useShutterMotion';

const defaultLabels = {
  photo: 'Take photo',
  start: 'Start recording',
  stop: 'Stop recording',
  processing: 'Processing',
  started: 'Recording started',
  stopped: 'Recording stopped',
};

type Props = ShutterState & {
  reduced: boolean;
  onPress: () => void | Promise<void>;
  labels?: typeof defaultLabels;
};

export const CameraShutterButton = memo(function CameraShutterButton({
  video,
  recording,
  busy,
  disabled,
  reduced,
  onPress,
  labels = defaultLabels,
}: Props) {
  const state = shutterState({ video, recording, busy, disabled });
  const feedback = useShutterMotion(state, reduced);
  const [gate] = useState(() => createShutterGate({ video, recording, busy, disabled }));
  useLayoutEffect(() => {
    gate.update({ video, recording, busy, disabled });
  }, [gate, video, recording, busy, disabled]);

  const previous = useRef(recording);
  useEffect(() => {
    if (previous.current === recording) return;
    previous.current = recording;
    AccessibilityInfo.announceForAccessibility(recording ? labels.started : labels.stopped);
  }, [recording, labels]);

  function activate(event: GestureResponderEvent) {
    // VoiceOver can deliver an activation without a preceding touch.
    const touch = event.nativeEvent.identifier != null;
    void gate.run(
      onPress,
      () => {
        feedback.photoPulse();
        // The recording handler can attach a microphone asynchronously.
        // Never vibrate across that boundary or while stopping a recording.
        haptics[cameraFeedback.photoCapture]();
      },
      touch,
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={labels[state.label]}
      accessibilityState={{ disabled: state.blocked, busy }}
      disabled={state.blocked}
      onPress={activate}
      onPressIn={() => {
        gate.pressIn();
        feedback.onPressIn();
      }}
      onPressOut={feedback.onPressOut}
      style={styles.ring}
    >
      <Animated.View pointerEvents="none" style={[styles.disc, feedback.style]} />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  ring: {
    width: shutter.diameter,
    height: shutter.diameter,
    borderRadius: shutter.diameter / 2,
    borderWidth: shutter.stroke,
    borderColor: shutter.white,
    alignItems: 'center',
    justifyContent: 'center',
    outlineColor: colors.background.screen + '55',
    outlineWidth: StyleSheet.hairlineWidth,
  },
  disc: { width: shutter.disc, height: shutter.disc },
});
