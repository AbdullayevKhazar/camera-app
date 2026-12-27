import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Children, Fragment, memo, type PropsWithChildren, type ReactNode } from 'react';
import { Animated, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { usePanelTransition } from '../motion/useMotion';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, sizes, spacing, typography, textScaling, type Spacing } from '@/theme';
import { GlassIconButton } from './GlassButtons';
import { GlassSurface, type SurfaceOptions } from './GlassSurface';
import { panelHeight } from './surfacePolicy';

const heights = {
  compact: sizes.button.small,
  standard: sizes.capsuleHeight,
  large: sizes.button.large,
};
const icon = sizes.icon.small;

function SymbolMark({ name }: { name: SFSymbol }) {
  return (
    <SymbolView
      accessible={false}
      name={name}
      size={icon}
      tintColor={colors.icon.primary}
      style={{ width: icon, height: icon }}
    />
  );
}

type CapsuleProps = PropsWithChildren<
  SurfaceOptions & {
    size?: keyof typeof heights;
    leadingSymbol?: SFSymbol;
    trailingSymbol?: SFSymbol;
  }
>;

export function GlassCapsule({
  size = 'standard',
  leadingSymbol,
  trailingSymbol,
  children,
  style,
  ...surface
}: CapsuleProps) {
  return (
    <GlassSurface
      {...surface}
      variant="floatingCapsule"
      style={[styles.capsule, { minHeight: heights[size] }, style]}
    >
      {leadingSymbol && <SymbolMark name={leadingSymbol} />}
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text {...textScaling.cameraValue} style={styles.value}>
          {children}
        </Text>
      ) : (
        children
      )}
      {trailingSymbol && <SymbolMark name={trailingSymbol} />}
    </GlassSurface>
  );
}

type ToolbarProps = PropsWithChildren<
  SurfaceOptions & {
    direction?: 'horizontal' | 'vertical';
    gap?: Spacing | 0;
    separators?: boolean;
  }
>;

export function GlassToolbar({
  direction = 'horizontal',
  gap = spacing[4],
  separators,
  children,
  style,
  ...surface
}: ToolbarProps) {
  const horizontal = direction === 'horizontal';
  return (
    <GlassSurface {...surface} variant="toolbar" style={[styles.toolbar, style]}>
      <ScrollView
        horizontal={horizontal}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.items,
          { flexDirection: horizontal ? 'row' : 'column', gap },
        ]}
      >
        {Children.toArray(children).map((child, index) => (
          <Fragment key={typeof child === 'object' && 'key' in child ? child.key : index}>
            {separators && index > 0 && (
              <View style={horizontal ? styles.verticalRule : styles.horizontalRule} />
            )}
            {child}
          </Fragment>
        ))}
      </ScrollView>
    </GlassSurface>
  );
}

type PanelProps = PropsWithChildren<
  SurfaceOptions & {
    header?: ReactNode;
    footer?: ReactNode;
    padding?: Spacing | 0;
    gap?: Spacing | 0;
  }
>;

export function GlassPanel({
  children,
  header,
  footer,
  gap = spacing[12],
  padding = spacing[16],
  style,
  ...surface
}: PanelProps) {
  return (
    <GlassSurface {...surface} variant="panel" style={[styles.panel, { gap, padding }, style]}>
      {header}
      {children}
      {footer}
    </GlassSurface>
  );
}

const accents = {
  neutral: colors.text.primary,
  active: colors.control.active,
  warning: colors.control.active,
  recording: colors.recording.active,
  disabled: colors.text.secondary,
};

export const GlassBadge = memo(function GlassBadge({
  label,
  variant = 'neutral',
  ...surface
}: SurfaceOptions & {
  label: string;
  variant?: keyof typeof accents;
}) {
  return (
    <GlassSurface {...surface} variant="floatingCapsule" style={[styles.badge, surface.style]}>
      <Text
        {...textScaling.metadata}
        accessibilityState={{ disabled: variant === 'disabled' }}
        accessibilityLabel={
          variant === 'warning'
            ? 'Warning, ' + label
            : variant === 'recording'
              ? 'Recording, ' + label
              : label
        }
        style={[typography.metadata, { color: accents[variant] }]}
      >
        {variant === 'warning' ? '⚠ ' : variant === 'recording' ? '● ' : ''}
        {label}
      </Text>
    </GlassSurface>
  );
});

type FloatingProps = Omit<PanelProps, 'style'> & {
  visible: boolean;
  position?: 'top' | 'bottom';
  maxHeight?: number;
  onDismiss?: () => void;
};

// Mount as a sibling of the preview in a full-window parent. Only the
// panel itself claims touches, leaving camera gestures outside untouched.
export function GlassFloatingPanel({
  visible,
  position = 'bottom',
  maxHeight,
  onDismiss,
  header,
  children,
  ...panel
}: FloatingProps) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const margin = spacing[12];
  const limit = panelHeight(height, insets.top, insets.bottom, margin, maxHeight);
  const transition = usePanelTransition(visible && limit > 0);
  if (!transition.mounted || !limit) return null;
  return (
    <View
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[
        StyleSheet.absoluteFill,
        {
          top: insets.top + margin,
          bottom: insets.bottom + margin,
          left: insets.left + margin,
          right: insets.right + margin,
          justifyContent: position === 'top' ? 'flex-start' : 'flex-end',
          alignItems: 'center',
        },
      ]}
    >
      <Animated.View
        collapsable={false}
        onAccessibilityEscape={visible ? onDismiss : undefined}
        style={[styles.floating, { maxHeight: limit }, transition.style]}
      >
        <GlassSurface material={panel.material} effect={panel.effect} style={{ maxHeight: limit }}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: panel.padding ?? spacing[16],
              gap: panel.gap ?? spacing[12],
            }}
          >
            {onDismiss ? (
              <View style={styles.header}>
                <View style={styles.title}>{header}</View>
                <GlassIconButton
                  symbol="xmark"
                  accessibilityLabel="Dismiss panel"
                  onPress={onDismiss}
                />
              </View>
            ) : (
              header
            )}
            {children}
            {panel.footer}
          </ScrollView>
        </GlassSurface>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  capsule: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[6],
    paddingHorizontal: spacing[12],
    maxWidth: '100%',
  },
  value: { ...typography.cameraValue, color: colors.text.primary, flexShrink: 1 },
  toolbar: { alignSelf: 'center', maxWidth: '100%', maxHeight: '100%' },
  items: { alignItems: 'center', padding: spacing[4] },
  verticalRule: {
    width: StyleSheet.hairlineWidth,
    height: sizes.icon.standard,
    backgroundColor: colors.separator.overlay,
  },
  horizontalRule: {
    height: StyleSheet.hairlineWidth,
    width: sizes.icon.standard,
    backgroundColor: colors.separator.overlay,
  },
  panel: { alignSelf: 'stretch', maxWidth: '100%' },
  badge: {
    alignSelf: 'center',
    minHeight: spacing[24],
    maxWidth: '100%',
    paddingHorizontal: spacing[8],
    paddingVertical: spacing[4],
    justifyContent: 'center',
  },
  floating: { maxWidth: '100%', flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing[8] },
  title: { flexShrink: 1, flexGrow: 1 },
});
