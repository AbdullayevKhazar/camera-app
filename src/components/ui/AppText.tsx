import { Text, type TextProps } from 'react-native';

import { colors, typography } from '@/theme/tokens';

type AppTextProps = TextProps & {
  variant: keyof typeof typography;
  tone?: 'primary' | 'secondary' | 'accent';
};

export function AppText({ variant, tone = 'primary', style, ...props }: AppTextProps) {
  return <Text {...props} style={[typography[variant], { color: colors[tone] }, style]} />;
}
