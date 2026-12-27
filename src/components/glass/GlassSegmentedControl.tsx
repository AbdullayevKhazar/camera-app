import { Host, Image, Picker, Text as NativeText } from '@expo/ui/swift-ui';
import { accessibilityLabel, frame, pickerStyle, tag } from '@expo/ui/swift-ui/modifiers';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useContext, useState } from 'react';
import { useSelectionMotion } from '../motion/useMotion';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { colors, radius, sizes, spacing, textScaling, typography } from '@/theme';
import { GlassSurface, SurfaceMotion, type SurfaceOptions } from './GlassSurface';
import { resolveSurface, segmentChange } from './surfacePolicy';
import { useGlassCapabilities } from './useGlassCapabilities';

type Option<T extends string> = {
  value: T;
  label: string;
  symbol?: SFSymbol;
  disabled?: boolean;
};

type Props<T extends string> = SurfaceOptions & {
  options: readonly Option<T>[];
  value: T;
  accessibilityLabel: string;
  onValueChange: (value: T) => void;
};

const pickerModifiers = [pickerStyle('segmented'), frame({ minHeight: sizes.minimumTarget })];

export function GlassSegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  accessibilityLabel: name,
  style,
  ...surface
}: Props<T>) {
  const { material } = useGlassCapabilities();
  const inside = useContext(SurfaceMotion) !== null;
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [proposal, setProposal] = useState<T>();
  const [revision, setRevision] = useState(0);

  // Expo Picker retains its own selection. Reset only a rejected change,
  // keeping the native animation intact for accepted selections.
  if (proposal !== undefined) {
    if (value !== proposal) setRevision((previous) => previous + 1);
    setProposal(undefined);
  }

  function select(next: T) {
    const change = segmentChange(options, value, next);
    if (change !== undefined) {
      if (native) setProposal(change);
      onValueChange(change);
    }
  }

  const needed = options.reduce<number>(
    (max, item) =>
      Math.max(
        max,
        item.symbol
          ? sizes.minimumTarget
          : item.label.length * typography.control.fontSize + spacing[24],
      ),
    sizes.minimumTarget,
  );
  const native =
    resolveSurface(inside, material, surface.material) === 'glass' &&
    fontScale <= 1.15 &&
    options.length > 1 &&
    width >= needed * options.length &&
    options.every((option) => !option.disabled);
  return (
    <View
      style={[styles.root, style]}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {native ? (
        <Host
          key={revision}
          matchContents={{ vertical: true }}
          colorScheme="dark"
          style={styles.host}
        >
          <Picker
            label={name}
            selection={value}
            onSelectionChange={select}
            modifiers={pickerModifiers}
          >
            {options.map((option) =>
              option.symbol ? (
                <Image
                  key={option.value}
                  systemName={option.symbol}
                  modifiers={[tag(option.value), accessibilityLabel(option.label)]}
                />
              ) : (
                <NativeText key={option.value} modifiers={[tag(option.value)]}>
                  {option.label}
                </NativeText>
              ),
            )}
          </Picker>
        </Host>
      ) : (
        <GlassSurface {...surface} variant="floatingCapsule" cornerRadius={radius[20]}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.track}
          >
            {options.map((option) => (
              <Segment
                key={option.value}
                option={option}
                group={name}
                selected={value === option.value}
                onSelect={select}
              />
            ))}
          </ScrollView>
        </GlassSurface>
      )}
    </View>
  );
}

function Segment<T extends string>({
  option,
  selected,
  onSelect,
  group,
}: {
  option: Option<T>;
  selected: boolean;
  onSelect: (value: T) => void;
  group: string;
}) {
  const opacity = useSelectionMotion(selected, option.disabled);
  return (
    <Pressable
      style={styles.segment}
      accessibilityRole="radio"
      accessibilityLabel={group + ', ' + option.label}
      accessibilityState={{ selected, checked: selected, disabled: !!option.disabled }}
      disabled={option.disabled}
      onPress={() => onSelect(option.value)}
    >
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.selection, { opacity }]}
      />
      {option.symbol ? (
        <SymbolView
          name={option.symbol}
          size={sizes.icon.small}
          style={styles.icon}
          tintColor={option.disabled ? colors.text.secondary : colors.text.primary}
        />
      ) : (
        <Text {...textScaling.control} style={[styles.label, option.disabled && styles.disabled]}>
          {option.label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { alignSelf: 'stretch', minHeight: sizes.minimumTarget, maxWidth: '100%' },
  host: { width: '100%' },
  track: { flexGrow: 1, padding: spacing[2] },
  segment: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: sizes.minimumTarget,
    minHeight: sizes.minimumTarget,
    paddingHorizontal: spacing[12],
  },
  selection: { borderRadius: radius[20], backgroundColor: colors.separator.overlay },
  label: { ...typography.control, color: colors.text.primary },
  disabled: { color: colors.text.secondary },
  icon: { width: sizes.icon.small, height: sizes.icon.small },
});
