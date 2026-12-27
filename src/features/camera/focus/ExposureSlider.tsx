import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, StyleSheet, Text, View, type AccessibilityActionEvent } from 'react-native';
import { SymbolView } from 'expo-symbols';
import { dialUpdates } from '@/components/controls/dialUpdates';
import { usePanelTransition } from '@/components/motion/useMotion';
import { useGlassCapabilities } from '@/components/glass/useGlassCapabilities';
import { colors, radius, sizes, spacing, textScaling, typography } from '@/theme';
import { evPosition, exposureDrag, exposureFormatter, labels, reticleSize } from './focus';
import type { ExposureControl } from './useFocusInteraction';

const label = exposureFormatter();
const idle = () => () => {};
const target = sizes.minimumTarget;

export function useExposureAccess(control?: ExposureControl, activity?: () => void) {
  const value = useSyncExternalStore(
    control?.values.subscribe ?? idle,
    () => control?.values.manual('EV') ?? control?.limits[2] ?? 0,
  );
  const access = control
    ? {
        accessible: true,
        accessibilityRole: 'adjustable' as const,
        accessibilityLabel: labels.exposure,
        accessibilityValue: { text: label(value) },
        accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
        onAccessibilityAction: ({ nativeEvent: { actionName } }: AccessibilityActionEvent) => {
          if (actionName !== 'increment' && actionName !== 'decrement') return;
          const [min, max] = control.limits;
          const next = Math.max(
            min,
            Math.min(max, value + (actionName === 'increment' ? 1 : -1) / 3),
          );
          activity?.();
          if (next !== value) void control.adjust('EV', next);
        },
      }
    : undefined;
  return { access, value };
}

function ExposureValueBadge({
  value,
  visible,
  left,
  top,
}: {
  value: number;
  visible: boolean;
  left: number;
  top: number;
}) {
  const { reduceTransparency } = useGlassCapabilities();
  const transition = usePanelTransition(visible);
  if (!transition.mounted) return null;
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      style={[
        styles.badge,
        {
          left,
          top,
          backgroundColor: reduceTransparency ? colors.glass.opaque : colors.overlay.scrim,
        },
        transition.style,
      ]}
    >
      <Text
        {...textScaling.cameraValue}
        adjustsFontSizeToFit
        numberOfLines={1}
        maxFontSizeMultiplier={1.3}
        style={styles.text}
      >
        {label(value)}
      </Text>
    </Animated.View>
  );
}

type Props = {
  control: ExposureControl;
  layout: { left: number; top: number; height: number };
  reticleLeft: number;
  adjusting: boolean;
  changeAdjustment: (active: boolean) => void;
  activity: () => void;
};

export function ExposureSlider({
  control,
  layout,
  reticleLeft,
  adjusting,
  changeAdjustment,
  activity,
}: Props) {
  const { limits, adjust } = control;
  const { access, value } = useExposureAccess(control, activity);
  const travel = layout.height - target;
  const drag = useRef<ReturnType<typeof exposureDrag> | null>(null);
  const [offset] = useState(
    () => new Animated.Value(evPosition(limits, value, travel), { useNativeDriver: true }),
  );
  useLayoutEffect(
    () => () => {
      drag.current?.cancel();
      drag.current = null;
    },
    [control],
  );
  useLayoutEffect(() => {
    if (!drag.current) offset.setValue(evPosition(limits, value, travel));
  }, [offset, limits, value, travel, adjusting]);

  function finish(y?: number) {
    if (!drag.current) return;
    drag.current.finish(y);
    drag.current = null;
    changeAdjustment(false);
  }
  return (
    <>
      <View
        {...access}
        style={[styles.touch, layout]}
        onStartShouldSetResponder={(e) => e.nativeEvent.touches.length === 1}
        onResponderGrant={(e) => {
          const initial = control.values.manual('EV') ?? limits[2];
          drag.current = exposureDrag(
            limits,
            initial,
            e.nativeEvent.pageY,
            travel,
            dialUpdates(initial, (v) => adjust('EV', v)),
            (pos) => offset.setValue(pos),
          );
          changeAdjustment(true);
        }}
        onResponderStart={(e) => {
          if (e.nativeEvent.touches.length !== 1) finish();
        }}
        onResponderMove={(e) => {
          if (e.nativeEvent.touches.length !== 1) finish();
          else drag.current?.move(e.nativeEvent.pageY);
        }}
        onResponderRelease={(e) => finish(e.nativeEvent.pageY)}
        onResponderTerminate={() => finish()}
        onResponderTerminationRequest={() => false}
      >
        <View pointerEvents="none" style={styles.track} />
        <Animated.View
          pointerEvents="none"
          style={[styles.sun, { transform: [{ translateY: offset }] }]}
        >
          <SymbolView
            name="sun.max.fill"
            tintColor={colors.focus.ring}
            size={18}
            style={styles.symbol}
          />
        </Animated.View>
      </View>
      <ExposureValueBadge
        value={value}
        visible={adjusting}
        left={reticleLeft}
        top={layout.top + layout.height / 2 - spacing[12]}
      />
    </>
  );
}

const styles = StyleSheet.create({
  touch: { position: 'absolute', width: target, alignItems: 'center' },
  track: {
    position: 'absolute',
    top: target / 2,
    bottom: target / 2,
    width: 3,
    borderColor: colors.overlay.scrim,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    backgroundColor: colors.focus.ring,
    opacity: 0.65,
  },
  sun: {
    position: 'absolute',
    top: (target - spacing[24]) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    width: spacing[24],
    height: spacing[24],
    borderRadius: radius.pill,
    backgroundColor: colors.overlay.scrim,
  },
  symbol: { width: 18, height: 18 },
  badge: {
    position: 'absolute',
    borderRadius: radius.pill,
    width: reticleSize,
    minHeight: spacing[24],
    justifyContent: 'center',
    paddingHorizontal: spacing[4],
  },
  text: { ...typography.cameraValue, color: colors.focus.ring, textAlign: 'center' },
});
