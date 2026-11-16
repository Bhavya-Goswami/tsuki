export type ThemeId = 'midnight' | 'oled' | 'slate' | 'daylight';

export interface Palette {
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceHi: string;
  hairline: string;
  hairlineHi: string;
  text: string;
  textDim: string;
  textFaint: string;
  accent: string;
  accentHi: string;
  accentSoft: string;
  accentBorder: string;
  violet: string;
  violetSoft: string;
  violetBorder: string;
  gold: string;
  goldSoft: string;
  goldBorder: string;
  success: string;
  successSoft: string;
  successBorder: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  info: string;
  infoSoft: string;
  infoBorder: string;
  scrim: string;
  glass: string;
  white: string;
  black: string;
  bgRgb: string;
  isLight: boolean;
  blurTint: 'dark' | 'light';
  onAccent: string;
  ctaBg: string;
  ctaText: string;
  heroText: string;
  heroTextDim: string;
  heroChipBg: string;
  heroChipBorder: string;
  heroDash: string;
  shimmerSweep: string;
  shadow: string;
}

export const font = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semi: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  display: 'Sora_600SemiBold',
  displayBold: 'Sora_700Bold',
  displayBlack: 'Sora_800ExtraBold',
} as const;

export const radius = {
  card: 14,
  chip: 999,
  sheet: 28,
  bar: 32,
} as const;

export const gutter = 20;

export const ACCENTS: { id: string; label: string; hex: string }[] = [
  { id: 'sakura', label: 'Sakura', hex: '#FF4D6D' },
  { id: 'ruby', label: 'Ruby', hex: '#FF5C5C' },
  { id: 'amber', label: 'Amber', hex: '#FFB454' },
  { id: 'gold', label: 'Gold', hex: '#FFC24B' },
  { id: 'lime', label: 'Lime', hex: '#A3E635' },
  { id: 'emerald', label: 'Emerald', hex: '#3DDC97' },
  { id: 'cyan', label: 'Cyan', hex: '#22D3EE' },
  { id: 'sky', label: 'Sky', hex: '#5CA8FF' },
  { id: 'violet', label: 'Violet', hex: '#8B7CFF' },
  { id: 'magenta', label: 'Magenta', hex: '#FF4DD8' },
];

export const THEMES: { id: ThemeId; label: string; tagline: string; swatch: [string, string, string] }[] = [
  { id: 'midnight', label: 'Midnight', tagline: 'The original Tsuki night', swatch: ['#07070C', '#1C1C29', '#F5F5FA'] },
  { id: 'oled', label: 'OLED Black', tagline: 'True black, battery friendly', swatch: ['#000000', '#18181F', '#F5F5FA'] },
  { id: 'slate', label: 'Slate', tagline: 'Cool steel-blue dark', swatch: ['#0F1218', '#232B37', '#F0F3F8'] },
  { id: 'daylight', label: 'Daylight', tagline: 'Bright paper-white light mode', swatch: ['#F3F4F8', '#FFFFFF', '#14161F'] },
];

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const c = ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

/** Luminance-preserving gray — used by monochrome mode and genre tiles. */
export function desaturateHex(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
  return `#${[y, y, y].map((v) => v.toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function isValidHex(value: string): boolean {
  return /^#?[0-9a-fA-F]{6}$/.test(value.trim());
}

export function normalizeHex(value: string): string {
  const v = value.trim().replace('#', '');
  return `#${v.toUpperCase()}`;
}

interface BaseTheme {
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceHi: string;
  hairline: string;
  hairlineHi: string;
  text: string;
  textDim: string;
  textFaint: string;
  glass: string;
  scrim: string;
  isLight: boolean;
  shimmerSweep: string;
  shadow: string;
  heroText: string;
  heroTextDim: string;
  heroChipBg: string;
  heroChipBorder: string;
  heroDash: string;
}

const DARK_HERO = {
  heroText: '#FFFFFF',
  heroTextDim: 'rgba(255,255,255,0.66)',
  heroChipBg: 'rgba(255,255,255,0.1)',
  heroChipBorder: 'rgba(255,255,255,0.18)',
  heroDash: 'rgba(255,255,255,0.28)',
};

const BASES: Record<ThemeId, BaseTheme> = {
  midnight: {
    bg: '#07070C',
    bgElevated: '#0E0E16',
    surface: '#13131D',
    surfaceHi: '#1C1C29',
    hairline: 'rgba(255,255,255,0.08)',
    hairlineHi: 'rgba(255,255,255,0.16)',
    text: '#F5F5FA',
    textDim: '#A6A6B8',
    textFaint: '#63637A',
    glass: 'rgba(14,14,22,0.66)',
    scrim: 'rgba(3,3,8,0.66)',
    isLight: false,
    shimmerSweep: 'rgba(255,255,255,0.065)',
    shadow: 'rgba(0,0,0,0.5)',
    ...DARK_HERO,
  },
  oled: {
    bg: '#000000',
    bgElevated: '#0A0A10',
    surface: '#101018',
    surfaceHi: '#18181F',
    hairline: 'rgba(255,255,255,0.1)',
    hairlineHi: 'rgba(255,255,255,0.18)',
    text: '#F5F5FA',
    textDim: '#A6A6B8',
    textFaint: '#63637A',
    glass: 'rgba(10,10,16,0.7)',
    scrim: 'rgba(0,0,0,0.7)',
    isLight: false,
    shimmerSweep: 'rgba(255,255,255,0.07)',
    shadow: 'rgba(0,0,0,0.6)',
    ...DARK_HERO,
  },
  slate: {
    bg: '#0F1218',
    bgElevated: '#151A22',
    surface: '#1A2029',
    surfaceHi: '#232B37',
    hairline: 'rgba(255,255,255,0.09)',
    hairlineHi: 'rgba(255,255,255,0.17)',
    text: '#F0F3F8',
    textDim: '#A8B0BF',
    textFaint: '#66707F',
    glass: 'rgba(21,26,34,0.68)',
    scrim: 'rgba(10,13,18,0.66)',
    isLight: false,
    shimmerSweep: 'rgba(255,255,255,0.07)',
    shadow: 'rgba(0,0,0,0.5)',
    ...DARK_HERO,
  },
  daylight: {
    bg: '#F3F4F8',
    bgElevated: '#FFFFFF',
    surface: '#FFFFFF',
    surfaceHi: '#E8EAF1',
    hairline: 'rgba(15,18,30,0.09)',
    hairlineHi: 'rgba(15,18,30,0.16)',
    text: '#14161F',
    textDim: '#525A6B',
    textFaint: '#8B93A6',
    glass: 'rgba(255,255,255,0.72)',
    scrim: 'rgba(243,244,248,0.7)',
    isLight: true,
    shimmerSweep: 'rgba(15,18,30,0.05)',
    shadow: 'rgba(30,35,60,0.16)',
    heroText: '#14161F',
    heroTextDim: 'rgba(20,22,31,0.66)',
    heroChipBg: 'rgba(20,22,31,0.07)',
    heroChipBorder: 'rgba(20,22,31,0.14)',
    heroDash: 'rgba(20,22,31,0.28)',
  },
};

const MONO_CHROMA = {
  dark: { accent: '#DCDCE4', accentHi: '#F4F4F8', violet: '#ABABBC', gold: '#CBCBD6', success: '#BEBEC9', warning: '#C6C6D0', danger: '#D0D0D9', info: '#B4B4C1' },
  light: { accent: '#2A2A34', accentHi: '#14141C', violet: '#5A5A66', gold: '#606068', success: '#4A4A55', warning: '#585862', danger: '#4E4E58', info: '#55555F' },
};

export function buildPalette(theme: ThemeId, accentHex: string, monochrome: boolean): Palette {
  const base = BASES[theme] ?? BASES.midnight;
  const mono = monochrome ? MONO_CHROMA[base.isLight ? 'light' : 'dark'] : null;

  const accent = mono ? mono.accent : accentHex;
  const accentHi = mono ? mono.accentHi : mixHex(accentHex, base.isLight ? '#000000' : '#FFFFFF', base.isLight ? 0.18 : 0.25);
  const violet = mono ? mono.violet : '#8B7CFF';
  const gold = mono ? mono.gold : '#FFC24B';
  const success = mono ? mono.success : '#3DDC97';
  const warning = mono ? mono.warning : '#FFB454';
  const danger = mono ? mono.danger : '#FF5C5C';
  const info = mono ? mono.info : '#5CA8FF';

  const [r, g, b] = hexToRgb(base.bg);

  return {
    ...base,
    bgRgb: `${r},${g},${b}`,
    blurTint: base.isLight ? 'light' : 'dark',
    accent,
    accentHi,
    accentSoft: rgba(accent, 0.14),
    accentBorder: rgba(accent, 0.35),
    violet,
    violetSoft: rgba(violet, 0.14),
    violetBorder: rgba(violet, 0.3),
    gold,
    goldSoft: rgba(gold, 0.12),
    goldBorder: rgba(gold, 0.22),
    success,
    successSoft: rgba(success, 0.13),
    successBorder: rgba(success, 0.28),
    warning,
    warningSoft: rgba(warning, 0.14),
    warningBorder: rgba(warning, 0.3),
    danger,
    dangerSoft: rgba(danger, 0.14),
    dangerBorder: rgba(danger, 0.3),
    info,
    infoSoft: rgba(info, 0.12),
    infoBorder: rgba(info, 0.24),
    onAccent: monochrome ? (base.isLight ? '#FFFFFF' : '#0A0A10') : luminance(accentHex) > 0.62 ? '#0A0A10' : '#FFFFFF',
    ctaBg: base.text,
    ctaText: base.bg,
    white: '#FFFFFF',
    black: '#0A0A10',
  };
}