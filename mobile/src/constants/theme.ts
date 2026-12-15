export type FontSizePreset = 'S' | 'M' | 'L' | 'XL';

export const COLORS = {
  bg: '#071510',
  surface: '#0d2219',
  surfaceElevated: '#102b20',
  card: '#0e291e',
  cardSelected: '#123828',
  border: 'rgba(16, 185, 129, 0.22)',
  borderStrong: 'rgba(16, 185, 129, 0.5)',
  emerald: '#10b981',
  emeraldDark: '#059669',
  emeraldLight: '#34d399',
  emeraldMuted: 'rgba(16, 185, 129, 0.14)',
  gold: '#f59e0b',
  goldLight: '#fbbf24',
  goldMuted: 'rgba(245, 158, 11, 0.16)',
  text: '#f8fafc',
  textSecondary: 'rgba(248, 250, 252, 0.84)',
  textMuted: 'rgba(248, 250, 252, 0.62)',
  textSubtle: 'rgba(248, 250, 252, 0.42)',
  danger: '#f87171',
  dangerMuted: 'rgba(239, 68, 68, 0.16)',
  overlay: 'rgba(3, 12, 9, 0.86)',
} as const;

export const FONT_SCALE: Record<
  FontSizePreset,
  { body: number; lineHeight: number; arabic: number; arabicLineHeight: number; label: string }
> = {
  S: { body: 15, lineHeight: 23, arabic: 17, arabicLineHeight: 28, label: 'Small' },
  M: { body: 17, lineHeight: 26, arabic: 20, arabicLineHeight: 33, label: 'Medium' },
  L: { body: 20, lineHeight: 30, arabic: 23, arabicLineHeight: 38, label: 'Large' },
  XL: { body: 23, lineHeight: 34, arabic: 26, arabicLineHeight: 42, label: 'Extra Large' },
};

export const DEFAULT_SERVER_URL = 'https://187.52.124.4.sslip.io';
