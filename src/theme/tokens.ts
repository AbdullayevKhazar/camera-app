export const colors = {
  background: '#080808',
  surface: '#161616',
  primary: '#F5F5F5',
  secondary: '#929292',
  accent: '#FFD60A',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const typography = {
  title: { fontSize: 40, fontWeight: '600', letterSpacing: -1.5 },
  body: { fontSize: 16, fontWeight: '400' },
  action: { fontSize: 16, fontWeight: '600' },
  caption: { fontSize: 12, fontWeight: '500', letterSpacing: 2.5 },
} as const;
