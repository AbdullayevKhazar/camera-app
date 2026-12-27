import { memo, useMemo } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useGlassCapabilities } from '@/components/glass/useGlassCapabilities';
import { colors, sizes, spacing, typography } from '@/theme';
import { positionOf, zoomLabel, type ZoomRange, type ZoomSource } from './zoom';
import { useDisplayValue, ZoomValueDisplay } from './ZoomValueDisplay';

function Readout({ source, range }: { source: ZoomSource; range: ZoomRange }) {
  const value = useDisplayValue(source, range);
  return <ZoomValueDisplay value={value} continuous large />;
}

function geometry(range: ZoomRange, radius: number) {
  const count = Math.min(90, Math.max(24, Math.round(range.span * 24)));
  const majors = range.presets.map((p) => ({
    position: positionOf(range, p.value),
    value: p.value,
  }));
  if (majors.at(-1)?.value !== range.max) majors.push({ position: 1, value: range.max });
  const ticks = Array.from({ length: count + 1 }, (_, i) => i / count).filter((pos) =>
    majors.every((m) => Math.abs(m.position - pos) > 0.6 / count),
  );
  const labelRadius = radius - spacing[40];
  let previous = -Infinity;
  return [
    ...ticks.map((position) => ({ position, major: false, label: '' })),
    ...majors.map(({ position, value }) => {
      const room = (position - previous) * Math.PI * labelRadius >= sizes.minimumTarget;
      if (room) previous = position;
      return { position, major: true, label: room ? zoomLabel(value) : '' };
    }),
  ].map((tick) => {
    const angle = tick.position * Math.PI;
    const height = tick.major ? spacing[16] : spacing[6];
    const at = (distance: number) => ({
      left: radius + Math.sin(angle) * distance,
      top: radius - Math.cos(angle) * distance,
    });
    return {
      ...tick,
      height,
      line: at(radius - spacing[8] - height / 2),
      caption: at(labelRadius),
      rotation: angle + 'rad',
    };
  });
}

export const ZoomWheel = memo(function ZoomWheel({
  diameter,
  range,
  source,
  position,
}: {
  diameter: number;
  range: ZoomRange;
  source: ZoomSource;
  position: Animated.Value;
}) {
  const { reduceTransparency } = useGlassCapabilities();
  const radius = diameter / 2;
  const ticks = useMemo(() => geometry(range, radius), [range, radius]);
  const rotate = useMemo(
    () => position.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-180deg'] }),
    [position],
  );
  const upright = useMemo(
    () => position.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }),
    [position],
  );
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      style={[
        styles.wheel,
        {
          width: diameter,
          height: radius,
          borderTopLeftRadius: radius,
          borderTopRightRadius: radius,
          backgroundColor: reduceTransparency ? colors.glass.opaque : colors.glass.translucent,
        },
      ]}
    >
      <Animated.View style={{ width: diameter, height: diameter, transform: [{ rotate }] }}>
        {ticks.map((tick) => (
          <View key={tick.position} style={StyleSheet.absoluteFill}>
            <View
              style={[
                styles.tick,
                tick.line,
                {
                  height: tick.height,
                  marginTop: -tick.height / 2,
                  transform: [{ rotate: tick.rotation }],
                },
                tick.major && styles.major,
              ]}
            />
            {!!tick.label && (
              <Animated.View
                style={[
                  styles.caption,
                  tick.caption,
                  {
                    opacity: position.interpolate({
                      inputRange: [
                        tick.position - 0.47,
                        tick.position - 0.42,
                        tick.position + 0.42,
                        tick.position + 0.47,
                      ],
                      outputRange: [0, 1, 1, 0],
                      extrapolate: 'clamp',
                    }),
                    transform: [{ rotate: upright }],
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  maxFontSizeMultiplier={1.2}
                  style={styles.text}
                >
                  {tick.label}
                </Text>
              </Animated.View>
            )}
          </View>
        ))}
      </Animated.View>
      <View style={styles.pointer} />
      <View style={styles.readout}>
        <Readout source={source} range={range} />
      </View>
    </View>
  );
});
const styles = StyleSheet.create({
  wheel: { alignItems: 'center', overflow: 'hidden' },
  tick: {
    position: 'absolute',
    width: 1,
    marginLeft: -0.5,
    backgroundColor: colors.separator.overlay,
  },
  major: { backgroundColor: colors.text.primary },
  caption: {
    position: 'absolute',
    width: sizes.minimumTarget,
    height: spacing[20],
    marginLeft: -sizes.minimumTarget / 2,
    marginTop: -spacing[20] / 2,
    justifyContent: 'center',
  },
  text: {
    ...typography.metadata,
    fontVariant: ['tabular-nums'],
    color: colors.text.primary,
    textAlign: 'center',
  },
  pointer: {
    position: 'absolute',
    top: spacing[4],
    height: spacing[24],
    width: spacing[2],
    backgroundColor: colors.control.active,
  },
  readout: { position: 'absolute', bottom: spacing[12], width: sizes.minimumTarget * 2 },
});
