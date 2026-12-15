import type { TranscriptSegment } from '../types/session';

export function pickSegmentText(
  item: {
    translations?: Record<string, string>;
    translatedFull?: string;
    text?: string;
    arabic?: string;
  },
  lang: string
): string {
  if (item.translations && item.translations[lang]) {
    return item.translations[lang];
  }
  if (item.translatedFull) return item.translatedFull;
  if (item.text) return item.text;
  if (lang === 'ar' && item.arabic) return item.arabic;
  if (item.translations && item.translations.en) return item.translations.en;
  return item.arabic || '';
}

export function segKeyFromData(data: {
  seq?: number | null;
  timestamp?: string | number | null;
}): string | null {
  if (data.seq !== undefined && data.seq !== null) {
    return `seq_${data.seq}`;
  }
  if (data.timestamp !== undefined && data.timestamp !== null) {
    return `ts_${String(data.timestamp).replace(/[^a-zA-Z0-9]/g, '')}`;
  }
  return null;
}

export function normForCompare(text?: string | null): string {
  return (text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function sortSegments(list: TranscriptSegment[]): TranscriptSegment[] {
  return [...list].sort((a, b) => {
    if (a.seq && b.seq) return a.seq - b.seq;
    return a.order - b.order;
  });
}

export function formatSavedDate(ts: number): string {
  try {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
