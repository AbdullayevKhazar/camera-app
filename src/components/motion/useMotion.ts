import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing } from 'react-native';
import { motion } from '@/theme';
import { useMotionPreference } from '../glass/useGlassCapabilities';
import { playTransition, replacementDirection } from './transitions';

const native = { useNativeDriver: true, isInteraction: false } as const;
const easeOut = Easing.out(Easing.cubic);

export function usePressFeedback(disabled = false) {
  const reduced = useMotionPreference();
  const [scale] = useState(() => new Animated.Value(motion.press.rest));
  useLayoutEffect(() => {
    if (disabled || reduced) scale.setValue(motion.press.rest);
    return () => scale.stopAnimation();
  }, [scale, disabled, reduced]);
  return {
    scale,
    onPressIn() {
      if (disabled || reduced) return;
      Animated.timing(scale, {
        ...native,
        toValue: motion.press.down,
        duration: motion.duration.instant,
        easing: easeOut,
      }).start();
    },
    // Pressable delivers onPressOut for releases and responder cancellation.
    onPressOut() {
      if (disabled || reduced) return;
      Animated.spring(scale, {
        ...native,
        ...motion.spring.buttonRelease,
        toValue: motion.press.rest,
      }).start();
    },
  };
}

// Use the same progress for opacity or a transform, never for layout.
export function useSelectionMotion(selected: boolean, disabled = false) {
  const reduced = useMotionPreference();
  const previous = useRef(selected);
  const [progress] = useState(() => new Animated.Value(selected ? 1 : 0));
  useLayoutEffect(() => {
    const toValue = selected ? 1 : 0;
    const changed = previous.current !== selected;
    previous.current = selected;
    if (!changed || reduced || disabled) {
      progress.setValue(toValue);
      return;
    }
    return playTransition(
      Animated.spring(progress, { ...native, ...motion.spring.selection, toValue }),
    );
  }, [progress, selected, reduced, disabled]);
  return progress;
}

export function usePanelTransition(visible: boolean) {
  const reduced = useMotionPreference();
  const [retained, setRetained] = useState(visible);
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(motion.panel.enterOffset));
  if (visible && !retained) setRetained(true);
  if (!visible && reduced && retained) setRetained(false);
  const mounted = visible || retained;

  useLayoutEffect(() => {
    if (!mounted || reduced) {
      opacity.setValue(visible ? 1 : 0);
      translateY.setValue(visible ? 0 : motion.panel.enterOffset);
      return;
    }
    const config = {
      ...native,
      duration: visible ? motion.duration.smooth : motion.panel.exitDuration,
      easing: visible ? easeOut : Easing.in(Easing.quad),
    };
    // Reverse from the live values without waiting for a native readback.
    return playTransition(
      Animated.parallel([
        Animated.timing(opacity, { ...config, toValue: visible ? 1 : 0 }),
        Animated.timing(translateY, { ...config, toValue: visible ? 0 : motion.panel.exitOffset }),
      ]),
      visible ? undefined : () => setRetained(false),
    );
  }, [mounted, opacity, translateY, reduced, visible]);

  return { mounted, style: reduced ? undefined : { opacity, transform: [{ translateY }] } };
}

// Replace content immediately. One incoming layer avoids stale outgoing
// labels and duplicate accessibility elements, even during a fast drag.
function useReplacement(value: string | number, continuous: boolean) {
  const reduced = useMotionPreference();
  const last = useRef({ value, time: -Infinity });
  const needsReset = useRef(false);
  const [progress] = useState(() => new Animated.Value(1));
  useLayoutEffect(() => {
    const now = performance.now();
    const direction = replacementDirection(
      last.current.value,
      value,
      now - last.current.time,
      motion.value.rapidInterval,
      reduced || continuous,
    );
    if (last.current.value !== value) last.current = { value, time: now };
    if (!direction) {
      if (needsReset.current) progress.setValue(1);
      needsReset.current = false;
      return;
    }
    needsReset.current = true;
    progress.setValue(direction > 0 ? 0 : 2);
    return playTransition(
      Animated.timing(progress, {
        ...native,
        toValue: 1,
        duration: motion.duration.normal,
        easing: easeOut,
      }),
    );
  }, [value, continuous, reduced, progress]);
  return progress;
}

export function useNumericTransition(value: number, continuous = false) {
  const progress = useReplacement(value, continuous);
  return useMemo(
    () => ({
      opacity: progress.interpolate({ inputRange: [0, 1, 2], outputRange: [0.55, 1, 0.55] }),
      transform: [
        {
          translateY: progress.interpolate({
            inputRange: [0, 1, 2],
            outputRange: [motion.value.offset, 0, -motion.value.offset],
          }),
        },
      ],
    }),
    [progress],
  );
}

// Compose with selection or replacement progress. Set either starting
// value to 1 to animate only the other property.
export function useFadeScale(
  progress: Animated.Value,
  fromOpacity = 0,
  fromScale: number = motion.press.down,
) {
  return useMemo(
    () => ({
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [fromOpacity, 1] }),
      transform: [
        { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [fromScale, 1] }) },
      ],
    }),
    [progress, fromOpacity, fromScale],
  );
}

export function useIconReplacement(symbol: string) {
  const progress = useReplacement(symbol, false);
  return useFadeScale(progress, 0.5, 0.9);
}
