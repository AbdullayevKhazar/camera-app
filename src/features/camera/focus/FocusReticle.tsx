import { useLayoutEffect, useState, type PropsWithChildren } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMotionPreference } from '@/components/glass/useGlassCapabilities';
import { playTransition } from '@/components/motion/transitions';
import { colors, motion, radius, sizes, spacing, typography } from '@/theme';
import { labels, reticleSize } from './focus';

const native = { useNativeDriver: true, isInteraction: false };
type Props = PropsWithChildren<{ left: number; top: number; fading: boolean; hide: () => void }>;

export function FocusReticle({ left, top, fading, hide, children }: Props) {
  const reduced = useMotionPreference();
  const [alpha] = useState(() => new Animated.Value(reduced ? 1 : 0));
  const [scale] = useState(() => new Animated.Value(reduced ? 1 : 100 / reticleSize));
  useLayoutEffect(() => {
    if (reduced) {
      scale.setValue(1);
      return;
    }
    return playTransition(
      Animated.timing(scale, {
        ...native,
        toValue: 1,
        duration: 220,
        easing: Easing.out(Easing.cubic),
      }),
    );
  }, [scale, reduced]);
  useLayoutEffect(() => {
    if (reduced) {
      alpha.setValue(fading ? 0 : 1);
      if (fading) hide();
      return;
    }
    return playTransition(
      Animated.timing(alpha, {
        ...native,
        toValue: fading ? 0 : 1,
        duration: fading ? motion.duration.smooth : motion.duration.instant,
      }),
      fading ? hide : undefined,
    );
  }, [alpha, fading, reduced, hide]);
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: alpha }]}
      pointerEvents={fading ? 'none' : 'box-none'}
      accessibilityElementsHidden={fading}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.frame, { left, top, transform: [{ scale }] }]}
      >
        <View style={styles.outline} />
      </Animated.View>
      {children}
    </Animated.View>
  );
}

export function FocusLockIndicator({
  top,
  unlock,
  focus,
  exposure,
}: {
  top: number;
  unlock: () => void;
  focus: boolean;
  exposure: boolean;
}) {
  return (
    <Pressable
      style={[styles.lock, { top }]}
      accessibilityRole="button"
      accessibilityLabel={
        focus && exposure ? labels.unlock : focus ? labels.unlockFocus : labels.unlockExposure
      }
      onPress={unlock}
    >
      <Text style={styles.label}>
        {focus && exposure ? 'AE/AF LOCK' : focus ? 'AF LOCK' : 'AE LOCK'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: {
    position: 'absolute',
    width: reticleSize,
    height: reticleSize,
    borderColor: colors.focus.ring,
    borderRadius: 3,
    borderWidth: 1.5,
  },
  outline: {
    position: 'absolute',
    inset: -2.5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.focus.outline,
    opacity: 0.58,
  },
  lock: {
    position: 'absolute',
    alignSelf: 'center',
    minHeight: sizes.minimumTarget,
    justifyContent: 'center',
  },
  label: {
    ...typography.control,
    backgroundColor: colors.focus.ring,
    color: colors.control.onActive,
    borderRadius: radius[6],
    overflow: 'hidden',
    paddingHorizontal: spacing[8],
    paddingVertical: spacing[4],
  },
});
