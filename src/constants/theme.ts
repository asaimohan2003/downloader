import { StyleSheet } from 'react-native';

export const colors = {
  background: '#050505',
  surface: '#111214',
  glass: 'rgba(255,255,255,0.07)',
  glassStrong: 'rgba(255,255,255,0.12)',
  glassBorder: 'rgba(255,255,255,0.16)',
  lime: '#D4FF2A',
  limeGlow: 'rgba(212,255,42,0.55)',
  limeMuted: 'rgba(212,255,42,0.14)',
  onLime: '#0A0A0A',
  textPrimary: '#F5F5F5',
  textSecondary: '#8A8A8F',
  divider: 'rgba(255,255,255,0.10)',
  danger: '#FF4D4D',
} as const;

// Names match the TTF files embedded by the expo-font config plugin.
export const fonts = {
  display: 'Unbounded_700Bold',
  displayBlack: 'Unbounded_900Black',
  displayMedium: 'Unbounded_500Medium',
  mono: 'SpaceMono_400Regular',
  monoBold: 'SpaceMono_700Bold',
} as const;

export const limeGlowShadow = '0 0 18px 2px rgba(212,255,42,0.55)';

export const glass = StyleSheet.create({
  card: {
    backgroundColor: colors.glass,
    borderColor: colors.glassBorder,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10), 0 10px 30px rgba(0,0,0,0.55)',
  },
});

export const text = StyleSheet.create({
  label: {
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1.2,
    color: colors.textSecondary,
    textTransform: 'uppercase',
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 13,
    letterSpacing: 0.4,
    color: colors.textPrimary,
    textTransform: 'uppercase',
  },
  number: {
    fontFamily: fonts.displayBlack,
    color: colors.textPrimary,
    fontVariant: ['tabular-nums'],
  },
});

/** Space reserved at the bottom of scrolling lists for the floating mini-player + tab bar. */
export const BOTTOM_CHROME = 190;
