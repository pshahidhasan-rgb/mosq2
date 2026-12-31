export const FONT_PX_MIN = 10;
export const FONT_PX_MAX = 50;
export const FONT_PX_DEFAULT = 17;

/** Accepts number | numeric string | garbage. Returns an integer clamped to [10, 50]. */
export function clampFontPx(input: unknown, fallback = FONT_PX_DEFAULT): number {
  if (input === null || input === undefined || String(input).trim() === '') return fallback;
  const n = typeof input === 'number' ? input : parseFloat(String(input).replace(',', '.'));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(FONT_PX_MAX, Math.max(FONT_PX_MIN, Math.round(n)));
}

export interface TextMetrics {
  body: number;
  lineHeight: number;
  arabic: number;
  arabicLineHeight: number;
  small: number;
  title: number;
}

export function getTextMetrics(px: number): TextMetrics {
  const body = clampFontPx(px);
  const arabic = Math.round(body * 1.18);
  return {
    body,
    lineHeight: Math.round(body * 1.5),
    arabic,
    arabicLineHeight: Math.round(arabic * 1.65),
    small: Math.max(9, Math.round(body * 0.82)),
    title: Math.round(body * 1.12),
  };
}
