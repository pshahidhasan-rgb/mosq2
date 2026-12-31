export interface Palette {
  bg: string;
  surface: string;
  surfaceElevated: string;
  card: string;
  cardSelected: string;
  border: string;
  borderStrong: string;
  emerald: string;
  emeraldDark: string;
  emeraldLight: string;
  emeraldMuted: string;
  gold: string;
  goldLight: string;
  goldMuted: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textSubtle: string;
  danger: string;
  dangerMuted: string;
  overlay: string;
  fillSubtle: string;
  fillStrong: string;
  trackOff: string;
  onAccent: string;
  inputBg: string;
  shadow: string;
}

export const DARK_PALETTE: Palette = {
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
  fillSubtle: 'rgba(255, 255, 255, 0.07)',
  fillStrong: 'rgba(255, 255, 255, 0.14)',
  trackOff: 'rgba(255, 255, 255, 0.2)',
  onAccent: '#071510',
  inputBg: '#071510',
  shadow: '#000000',
};

export const LIGHT_PALETTE: Palette = {
  bg: '#f2f8f5',
  surface: '#ffffff',
  surfaceElevated: '#f7fbf9',
  card: '#ffffff',
  cardSelected: '#e3f4ec',
  border: 'rgba(5, 150, 105, 0.22)',
  borderStrong: 'rgba(5, 150, 105, 0.55)',
  emerald: '#059669',
  emeraldDark: '#047857',
  emeraldLight: '#047857',
  emeraldMuted: 'rgba(5, 150, 105, 0.12)',
  gold: '#b45309',
  goldLight: '#92400e',
  goldMuted: 'rgba(180, 83, 9, 0.12)',
  text: '#0b1f17',
  textSecondary: 'rgba(11, 31, 23, 0.86)',
  textMuted: 'rgba(11, 31, 23, 0.64)',
  textSubtle: 'rgba(11, 31, 23, 0.46)',
  danger: '#dc2626',
  dangerMuted: 'rgba(220, 38, 38, 0.10)',
  overlay: 'rgba(10, 30, 22, 0.45)',
  fillSubtle: 'rgba(11, 31, 23, 0.06)',
  fillStrong: 'rgba(11, 31, 23, 0.12)',
  trackOff: 'rgba(11, 31, 23, 0.2)',
  onAccent: '#ffffff',
  inputBg: '#ffffff',
  shadow: '#0b1f17',
};
