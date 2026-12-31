export type FontSizePreset = 'S' | 'M' | 'L' | 'XL';
export type ThemeMode = 'system' | 'light' | 'dark';

export { DARK_PALETTE, LIGHT_PALETTE, type Palette } from './palettes';
export { DARK_PALETTE as COLORS } from './palettes';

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
