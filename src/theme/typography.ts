import type { TextProps, TextStyle } from 'react-native';
import { defineTokens } from './defineTokens';

// Leave fontFamily and lineHeight to the system. Numeric columns keep a stable width.
const tabular = ['tabular-nums'] as const;

export const typography = defineTokens({
  screenTitle: { fontSize: 22, fontWeight: '600' },
  sectionTitle: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, fontWeight: '400' },
  control: { fontSize: 13, fontWeight: '500' },
  cameraValue: { fontSize: 13, fontWeight: '600', fontVariant: tabular },
  metadata: { fontSize: 11, fontWeight: '500' },
  recordingTimer: { fontSize: 17, fontWeight: '600', fontVariant: tabular },
} as const satisfies Record<string, TextStyle>);

export type TypographyRole = keyof typeof typography;

// These are Text props, separate from styles so scaling stays enabled without a fixed cap.
export const textScaling = defineTokens({
  screenTitle: { allowFontScaling: true, dynamicTypeRamp: 'title2' },
  sectionTitle: { allowFontScaling: true, dynamicTypeRamp: 'headline' },
  body: { allowFontScaling: true, dynamicTypeRamp: 'body' },
  control: { allowFontScaling: true, dynamicTypeRamp: 'footnote' },
  cameraValue: { allowFontScaling: true, dynamicTypeRamp: 'footnote' },
  metadata: { allowFontScaling: true, dynamicTypeRamp: 'caption2' },
  recordingTimer: { allowFontScaling: true, dynamicTypeRamp: 'headline' },
} as const satisfies Record<
  TypographyRole,
  Required<Pick<TextProps, 'allowFontScaling' | 'dynamicTypeRamp'>>
>);
