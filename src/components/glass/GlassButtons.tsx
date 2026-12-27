import { Button, Host, HStack, Image, Text as NativeText } from '@expo/ui/swift-ui';
import {
  accessibilityAddTraits,
  accessibilityHint,
  accessibilityIdentifier,
  accessibilityLabel,
  accessibilityValue,
  buttonBorderShape,
  buttonStyle,
  contentShape,
  controlSize,
  disabled,
  font,
  foregroundStyle,
  frame,
  glassEffect,
  padding,
  shapes,
  tint,
} from '@expo/ui/swift-ui/modifiers';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { createContext, memo, useContext, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, glass, radius, sizes, spacing, textScaling, typography } from '@/theme';
import { useGlassCapabilities } from './useGlassCapabilities';
import type { GlassMaterial } from './glassCapabilities';
import { SurfaceMotion } from './GlassSurface';
import { usePressFeedback } from '../motion/useMotion';
import { buttonState, type ButtonAction, type ButtonSize, type ButtonVariant } from './buttonState';

type Common = {
  size?: ButtonSize;
  variant?: ButtonVariant;
  disabled?: boolean;
  accessibilityHint?: string;
  testID?: string;
};
type Icon = { symbol: SFSymbol; accessibilityLabel: string; label?: never };
type Caption = { label: string; symbol?: SFSymbol; accessibilityLabel?: string };
type Content = Icon | Caption;
type Press = { onPress: () => void };
type Props = Common & Content & ButtonAction;

export const GlassIconButton = memo(function GlassIconButton(props: Common & Icon & Press) {
  return <Control {...props} />;
});
export const GlassButton = memo(function GlassButton(props: Common & Caption & Press) {
  return <Control {...props} />;
});
export const GlassToggleButton = memo(function GlassToggleButton(
  props: Common & Content & { selected: boolean; onValueChange: (selected: boolean) => void },
) {
  return <Control {...props} />;
});
export const GlassSelectableButton = memo(function GlassSelectableButton(
  props: Common & Content & Press & { selected: boolean },
) {
  return <Control {...props} />;
});

const metrics = {
  small: { face: sizes.button.small, icon: sizes.icon.small },
  medium: { face: sizes.button.standard, icon: sizes.icon.standard },
  large: { face: sizes.button.large, icon: sizes.icon.large },
} as const;

const Row = createContext<GlassMaterial | null>(null);

// Adjacent buttons share a single accessibility subscription and SwiftUI host.
export function GlassButtonRow({
  children,
  fallback = false,
}: {
  children: ReactNode;
  fallback?: boolean;
}) {
  const inside = useContext(SurfaceMotion) !== null;
  const { material } = useGlassCapabilities();
  const resolved = fallback && material === 'glass' ? 'translucent' : material;
  if (inside) return <View style={styles.row}>{children}</View>;
  return (
    <Row.Provider value={resolved}>
      {resolved === 'glass' ? (
        <Host matchContents colorScheme="dark">
          <HStack spacing={spacing[8]}>{children}</HStack>
        </Host>
      ) : (
        <View style={styles.row}>{children}</View>
      )}
    </Row.Provider>
  );
}

function Control(props: Props) {
  const inside = useContext(SurfaceMotion) !== null;
  const row = useContext(Row);
  const material = inside ? 'plain' : row;
  if (!material)
    return (
      <GlassButtonRow>
        <Control {...props} />
      </GlassButtonRow>
    );
  const name = props.accessibilityLabel?.trim() || props.label?.trim();
  if (!name) throw new Error('Glass buttons require a descriptive label.');
  const state = buttonState(props);
  const { face, icon } = metrics[props.size ?? 'medium'];
  const fill = state.selected ? colors.control.active : colors.text.primary;
  const ink = state.disabled
    ? colors.control.disabled
    : state.prominent
      ? colors.control.onActive
      : state.destructive
        ? colors.recording.active
        : colors.icon.primary;
  const model = { props, state, name, face, icon, fill, ink };
  return material === 'glass' ? (
    <NativeButton {...model} />
  ) : (
    <FallbackButton {...model} material={material} />
  );
}

type Model = {
  props: Props;
  state: ReturnType<typeof buttonState>;
  name: string;
  face: number;
  icon: number;
  fill: string;
  ink: string;
};

function NativeButton({ props, state, name, face, icon, fill, ink }: Model) {
  const shape = props.label ? 'capsule' : 'circle';
  // Use a custom SwiftUI label when the face must be smaller than the target,
  // or when a system style would add padding around a circular symbol.
  const custom = face < sizes.minimumTarget || (!props.label && props.variant !== 'prominent');
  const labelModifiers = custom
    ? [
        ...(props.label ? [padding({ horizontal: spacing[12] })] : []),
        props.label ? frame({ minHeight: face }) : frame({ width: face, height: face }),
        glassEffect({
          glass: {
            variant: 'regular',
            interactive: !state.disabled,
            ...(state.prominent ? { tint: fill } : {}),
          },
          shape,
        }),
        frame({ minWidth: sizes.minimumTarget, minHeight: sizes.minimumTarget }),
        contentShape(shapes.rectangle()),
      ]
    : [];
  return (
    <Button
      role={state.destructive ? 'destructive' : 'default'}
      onPress={state.press}
      modifiers={[
        buttonStyle(custom ? 'plain' : state.prominent ? 'glassProminent' : 'glass'),
        buttonBorderShape(shape),
        controlSize(props.size === 'large' ? 'extraLarge' : 'large'),
        ...(custom
          ? []
          : [
              props.label
                ? frame({ minWidth: sizes.minimumTarget, minHeight: face })
                : frame({ width: face, height: face }),
              contentShape(shapes.rectangle()),
            ]),
        ...(state.prominent && !custom ? [tint(fill)] : []),
        foregroundStyle(ink),
        disabled(state.disabled),
        accessibilityLabel(name),
        ...(props.accessibilityHint ? [accessibilityHint(props.accessibilityHint)] : []),
        ...(props.testID ? [accessibilityIdentifier(props.testID)] : []),
        ...(state.selected ? [accessibilityAddTraits(['isSelected'])] : []),
        ...(state.toggle
          ? [
              accessibilityAddTraits(['isToggle']),
              accessibilityValue(state.selected ? 'On' : 'Off'),
            ]
          : []),
      ]}
    >
      <HStack spacing={spacing[6]} modifiers={labelModifiers}>
        {props.symbol && <Image systemName={props.symbol} size={icon} color={ink} />}
        {props.label && (
          <NativeText modifiers={[font({ textStyle: 'footnote', weight: 'medium' })]}>
            {props.label}
          </NativeText>
        )}
      </HStack>
    </Button>
  );
}

function FallbackButton({
  props,
  state,
  name,
  face,
  icon,
  fill,
  ink,
  material,
}: Model & {
  material: 'opaque' | 'translucent' | 'plain';
}) {
  const { scale, onPressIn, onPressOut } = usePressFeedback(state.disabled);
  return (
    <Pressable
      testID={props.testID}
      accessibilityLabel={name}
      accessibilityHint={props.accessibilityHint}
      accessibilityRole={state.toggle ? 'switch' : 'button'}
      accessibilityState={{
        disabled: state.disabled,
        selected: state.selectable ? state.selected : undefined,
        checked: state.toggle ? state.selected : undefined,
      }}
      style={styles.target}
      disabled={state.disabled}
      onPress={state.press}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
    >
      <Animated.View
        style={[
          styles.face,
          props.label
            ? { minHeight: face, paddingHorizontal: spacing[12] }
            : { width: face, height: face },
          state.prominent
            ? { backgroundColor: fill }
            : material !== 'plain' && glass.circularControl.fallback[material],
          { transform: [{ scale }] },
        ]}
      >
        {props.symbol && (
          <SymbolView
            name={props.symbol}
            size={icon}
            tintColor={ink}
            style={{ width: icon, height: icon }}
          />
        )}
        {props.label && (
          <Text {...textScaling.control} style={[typography.control, { color: ink }]}>
            {props.label}
          </Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  target: {
    minWidth: sizes.minimumTarget,
    minHeight: sizes.minimumTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  face: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[6],
    borderRadius: radius.pill,
  },
});
