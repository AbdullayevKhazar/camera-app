// Preserve the appearance of existing screens. New components import from @/theme.
import { palette } from './colors';
import { spacing as scale } from './spacing';

export const colors = {
  background: '#080808',
  surface: '#161616',
  primary: '#F5F5F5',
  secondary: '#929292',
  accent: palette.activeYellow,
  record: palette.recordingRed,
  glass: 'rgba(8, 8, 8, 0.72)',
  selected: '#332D12',
  divider: '#333333',
} as const;

export const spacing = {
  xs: scale[4],
  sm: scale[8],
  md: scale[16],
  lg: scale[24],
  xl: scale[32],
} as const;

export const typography = {
  control: { fontSize: 13, fontWeight: '600', letterSpacing: 0.1 },
  label: { fontSize: 12, fontWeight: '500' },
  title: { fontSize: 40, fontWeight: '600', letterSpacing: -1.5 },
  body: { fontSize: 16, fontWeight: '400' },
  action: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 12, fontWeight: '500', letterSpacing: 2.5 },
} as const;
