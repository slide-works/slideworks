import { Platform, type TextStyle } from 'react-native';
import { tokens } from './tokens.generated';

// The app's theme: dark only (the night slides and every mockup), built from the generated design tokens. The few
// colours tokens.css lacks come from the SW-884 mockup CSS, each named by its mockup rule.
export type Colors = Record<
  | 'background'
  | 'surface'
  | 'raised'
  | 'text'
  | 'muted'
  | 'faint'
  | 'border'
  | 'chip'
  | 'accent'
  | 'onAccent'
  | 'primary'
  | 'onPrimary'
  | 'light'
  | 'onLight'
  | 'good'
  | 'bad'
  | 'live'
  | 'subtitles'
  | 'onSubtitles'
  | 'paused'
  | 'onPaused'
  | 'offline'
  | 'scrim',
  string
>;

export const darkColors: Colors = {
  background: tokens.night,
  surface: tokens.panelInverse,
  raised: '#161c2c', // mockup .sheet background
  text: tokens.nightInk,
  muted: tokens.nightMuted,
  faint: '#64748b', // mockup .ccs-l (the dimmest label on night)
  border: tokens.nightLine,
  chip: tokens.nightLine,
  accent: tokens.accentGlow,
  onAccent: tokens.night,
  primary: tokens.accent,
  onPrimary: tokens.onAccent,
  light: tokens.card,
  onLight: tokens.ink,
  good: tokens.goodSoft,
  bad: tokens.badSoft,
  live: '#4ade80', // mockup .live::before (the LIVE dot)
  subtitles: '#7a5af8', // mockup --later (.bigbtn.violet)
  onSubtitles: tokens.onAccent,
  paused: '#fbbf24', // mockup .cc .ctl.warn (paused amber)
  onPaused: '#1c1708', // mockup .cc .ctl.warn text
  offline: tokens.warn,
  scrim: '#0000008c', // mockup .sheet-dim, rgb(0 0 0 / .55)
};

export const space = {
  xs: tokens.space1,
  sm: tokens.space2,
  md: tokens.space3,
  lg: tokens.space4,
  xl: tokens.space5,
} as const;

export const radius = {
  sm: tokens.radiusSm,
  md: tokens.radiusMd,
  lg: tokens.radiusLg,
  xl: tokens.radiusXl,
  pill: tokens.radiusPill,
} as const;

export const fonts = {
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
} as const;

// The type ramp. The mockup phone is 292 px wide and a real one about 390 dp, so each mockup size is scaled by 4/3.
export const type = {
  title: { fontSize: 24, lineHeight: 30, fontWeight: '800' }, // .app-logo / .app-h, 17-18 px
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '700' }, // .sheet h4 / .wait b, 14-16 px
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' }, // .app-p / .setrow, 12-12.5 px
  small: { fontSize: 14, lineHeight: 19, fontWeight: '400' }, // .langlist small / .tiny, 10.5-11 px
  label: {
    fontSize: 12,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  }, // .s-now / .ccs-l, 9-9.5 px, .12em
  clock: { fontSize: 24, lineHeight: 28, fontWeight: '600', fontFamily: fonts.mono }, // .s-stat .clock, 17 px
} as const satisfies Record<string, TextStyle>;

export type Theme = {
  colors: Colors;
  space: typeof space;
  radius: typeof radius;
  type: typeof type;
  fonts: typeof fonts;
};

const darkTheme: Theme = { colors: darkColors, space, radius, type, fonts };

// Always the dark theme, whatever the phone's colour scheme (plan decision D1).
export function useTheme(): Theme {
  return darkTheme;
}
