import type { ScriptureReference } from '../types/session';

export interface LanguageOption {
  code: string;
  name: string;
  native: string;
  flag: string;
  rtl?: boolean;
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', native: 'English', flag: '🇬🇧' },
  { code: 'ar', name: 'Arabic', native: 'العربية', flag: '🇸🇦', rtl: true },
  { code: 'uz', name: 'Uzbek', native: 'O‘zbekcha', flag: '🇺🇿' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', flag: '🇹🇷' },
  { code: 'ur', name: 'Urdu', native: 'اردو', flag: '🇵🇰', rtl: true },
  { code: 'bn', name: 'Bengali', native: 'বাংলা', flag: '🇧🇩' },
  { code: 'fr', name: 'French', native: 'Français', flag: '🇫🇷' },
  { code: 'zh', name: 'Chinese (Mandarin)', native: '中文 (普通话)', flag: '🇨🇳' },
  { code: 'zh-TW', name: 'Traditional Chinese', native: '中文 (繁體)', flag: '🇹🇼' },
  { code: 'id', name: 'Indonesian', native: 'Bahasa', flag: '🇮🇩' },
  { code: 'so', name: 'Somali', native: 'Soomaali', flag: '🇸🇴' },
];

export const RTL_LANG_CODES = new Set(['ar', 'ur']);

export function isRtlLanguage(code?: string | null): boolean {
  return Boolean(code && RTL_LANG_CODES.has(code));
}

export function getLanguageOption(code?: string | null): LanguageOption {
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
}

export function getBookButtonLabel(kind: 'quran' | 'hadith', lang = 'en'): string {
  const map: Record<string, { quran: string; hadith: string }> = {
    en: { quran: 'Tafsir', hadith: 'Sharh' },
    ar: { quran: 'تفسير', hadith: 'شرح' },
    ur: { quran: 'تفسیر', hadith: 'شرح' },
    bn: { quran: 'তাফসীর', hadith: 'ব্যাখ্যা' },
    tr: { quran: 'Tefsir', hadith: 'Şerh' },
    uz: { quran: 'Tafsir', hadith: 'Sharh' },
    fr: { quran: 'Tafsir', hadith: 'Explication' },
    zh: { quran: '注释', hadith: '讲解' },
    'zh-TW': { quran: '註釋', hadith: '講解' },
    id: { quran: 'Tafsir', hadith: 'Syarah' },
    so: { quran: 'Tafsiir', hadith: 'Sharaxaad' },
  };
  const entry = map[lang] || map.en;
  return kind === 'hadith' ? entry.hadith : entry.quran;
}

export function getLocalizedRefLabel(reference?: ScriptureReference | null, lang = 'en'): string {
  if (!reference) return '';
  if (reference.labels && reference.labels[lang]) return reference.labels[lang];
  if (reference.labels && reference.labels.en) return reference.labels.en;
  if (reference.reference) return reference.reference;
  return '';
}
