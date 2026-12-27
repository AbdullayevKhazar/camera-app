import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Pressable, StyleSheet, type PressableProps } from 'react-native';
import { AppText } from '../ui/AppText';
import { colors } from '@/theme/tokens';

type Props = Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  icon?: SFSymbol;
  title?: string;
  selected?: boolean;
  glass?: boolean;
  tint?: string;
};

export function CameraButton({ label, icon, title, selected, glass, tint, ...props }: Props) {
  const color = tint ?? (selected ? colors.accent : colors.primary);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: !!props.disabled }}
      {...props}
      style={({ pressed }) => [
        styles.base,
        glass && styles.glass,
        !!title && styles.titled,
        selected && !!title && styles.active,
        (pressed || props.disabled) && styles.dim,
      ]}
    >
      {icon && (
        <SymbolView
          name={icon}
          size={title ? 16 : 20}
          weight="medium"
          tintColor={color}
          style={{ width: title ? 18 : 24, height: title ? 18 : 24 }}
        />
      )}
      {title && (
        <AppText variant="control" maxFontSizeMultiplier={1.3} style={{ color }}>
          {title}
        </AppText>
      )}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  base: {
    minHeight: 44,
    minWidth: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  glass: { backgroundColor: colors.glass },
  titled: { paddingHorizontal: 14, backgroundColor: colors.surface },
  active: { backgroundColor: colors.selected },
  dim: { opacity: 0.48 },
});
