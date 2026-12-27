import { defineTokens } from './defineTokens';

export const palette = defineTokens({
  pureBlack: '#000000',
  carbon: '#111113',
  graphite: '#1C1C1E',
  primaryWhite: '#FFFFFF',
  secondarySilver: '#A1A1A6',
  activeYellow: '#FFD60A',
  recordingRed: '#FF453A',
  successGreen: '#30D158',
});

// Apply this backing locally behind controls and readouts, never across the preview.
const scrim = `${palette.pureBlack}E0` as const;
const disabled = `${palette.secondarySilver}CC` as const;

export const colors = defineTokens({
  background: { screen: palette.pureBlack, viewfinder: palette.pureBlack },
  surface: { base: palette.carbon, raised: palette.graphite },
  text: {
    primary: palette.primaryWhite,
    secondary: palette.secondarySilver,
    onAccent: palette.pureBlack,
  },
  icon: {
    primary: palette.primaryWhite,
    secondary: palette.secondarySilver,
    active: palette.activeYellow,
    disabled,
  },
  control: {
    active: palette.activeYellow,
    onActive: palette.pureBlack,
    disabled,
    disabledSurface: palette.graphite,
  },
  focus: { ring: palette.activeYellow, outline: palette.pureBlack },
  recording: {
    idle: palette.secondarySilver,
    active: palette.recordingRed,
    timer: palette.primaryWhite,
    background: scrim,
  },
  success: palette.successGreen,
  separator: { surface: `${palette.primaryWhite}29`, overlay: `${palette.primaryWhite}52` },
  overlay: {
    scrim,
    primary: palette.primaryWhite,
    secondary: palette.secondarySilver,
  },
  glass: { translucent: scrim, opaque: palette.graphite },
});
