import {
  Children,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
} from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GlassCapsule } from '@/components/glass/GlassSurfaces';
import { colors, radius, sizes, spacing, textScaling, typography } from '@/theme';

export function ZoomPresetSelector({
  children,
  dragging = false,
  activeIndex,
}: {
  children: ReactNode;
  dragging?: boolean;
  activeIndex?: number;
}) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const contentWidth = Children.count(children) * sizes.button.large;
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (width && width < contentWidth && activeIndex !== undefined && !dragging)
      scroll.current?.scrollTo({
        x: Math.min(
          contentWidth - width,
          Math.max(0, (activeIndex + 0.5) * sizes.button.large - width / 2),
        ),
        animated: false,
      });
  }, [width, contentWidth, activeIndex, dragging]);
  return (
    <GlassCapsule style={styles.capsule}>
      <ScrollView
        ref={scroll}
        onLayout={
          activeIndex === undefined
            ? undefined
            : (event) => setWidth(event.nativeEvent.layout.width)
        }
        horizontal
        bounces={false}
        scrollEnabled={!dragging}
        showsHorizontalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </GlassCapsule>
  );
}

type Lens = { id: string; type: string };
const names: Record<string, string> = {
  'ultra-wide-angle': 'Ultra',
  'wide-angle': 'Wide',
  telephoto: 'Tele',
};
const order = Object.keys(names);

// A physical device choice says nothing about the current digital crop.
type LensProps = {
  lenses: readonly Lens[];
  selected?: string;
  disabled: boolean;
  choose: (id: string) => void;
};

export function PhysicalLenses(props: LensProps) {
  const buttons = lensButtons(props);
  return buttons.length > 1 ? <ZoomPresetSelector>{buttons}</ZoomPresetSelector> : null;
}

export function lensButtons({ lenses, selected, disabled, choose }: LensProps) {
  const devices = lenses
    .filter((lens) => names[lens.type])
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
  return devices.map(({ id, type }) => {
    const active = id === selected;
    return (
      <Pressable
        key={id}
        accessibilityRole="button"
        accessibilityLabel={names[type] + ' lens'}
        accessibilityState={{ selected: active, disabled }}
        disabled={disabled}
        onPress={() => {
          if (!disabled && !active) choose(id);
        }}
        style={({ pressed }) => [styles.target, (pressed || disabled) && styles.dim]}
      >
        <PresetFace selected={active} label={names[type] ?? type} />
      </Pressable>
    );
  });
}

export function PresetFace({
  selected,
  label,
  digital = false,
  children,
}: {
  selected: boolean;
  label: string;
  digital?: boolean;
  children?: ReactNode;
}) {
  return (
    <View style={[styles.face, selected && styles.selected]}>
      {children ?? (
        <Text
          {...textScaling.cameraValue}
          maxFontSizeMultiplier={1.3}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.text, selected && styles.active]}
        >
          {label}
        </Text>
      )}
      {digital && <View style={styles.digital} />}
    </View>
  );
}

const styles = StyleSheet.create({
  capsule: { height: sizes.capsuleHeight, paddingHorizontal: spacing[4] },
  target: {
    minWidth: sizes.minimumTarget,
    minHeight: sizes.minimumTarget,
    justifyContent: 'center',
  },
  face: {
    minWidth: sizes.minimumTarget,
    height: sizes.button.small,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: spacing[6],
  },
  selected: { backgroundColor: colors.separator.surface },
  text: { ...typography.cameraValue, color: colors.text.primary },
  active: { color: colors.control.active },
  digital: {
    position: 'absolute',
    bottom: spacing[4],
    height: spacing[2],
    width: spacing[6],
    borderRadius: radius.pill,
    backgroundColor: colors.icon.secondary,
  },
  dim: { opacity: 0.55 },
});
