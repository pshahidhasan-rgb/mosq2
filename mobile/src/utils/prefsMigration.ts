import { clampFontPx, FONT_PX_DEFAULT } from './textMetrics';

export const CURRENT_ONBOARDING_VERSION = 1;

const LEGACY_PRESET_MAP: Record<string, number> = {
  S: 15,
  M: 17,
  L: 20,
  XL: 23,
};

export interface PrefsLike {
  language: string;
  uiLanguage: string;
  fontSizePx: number;
  fontSize?: 'S' | 'M' | 'L' | 'XL';
  themeMode: 'system' | 'light' | 'dark';
  showArabic: boolean;
  keepAwake: boolean;
  serverUrl: string;
  onboardingVersion: number;
  readingInterests: string[];
  liveInputLang: string;
  liveOutputLang: string;
}

export function migratePreferences(raw: unknown, defaults: PrefsLike): PrefsLike {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const language = typeof obj.language === 'string' && obj.language.trim() ? obj.language.trim() : defaults.language;
  const uiLanguage = typeof obj.uiLanguage === 'string' && obj.uiLanguage.trim() ? obj.uiLanguage.trim() : language;

  let fontSizePx = defaults.fontSizePx || FONT_PX_DEFAULT;
  if (obj.fontSizePx !== undefined && obj.fontSizePx !== null) {
    fontSizePx = clampFontPx(obj.fontSizePx, FONT_PX_DEFAULT);
  } else if (typeof obj.fontSize === 'string' && LEGACY_PRESET_MAP[obj.fontSize]) {
    fontSizePx = LEGACY_PRESET_MAP[obj.fontSize];
  }

  const themeMode =
    obj.themeMode === 'light' || obj.themeMode === 'dark' || obj.themeMode === 'system'
      ? obj.themeMode
      : defaults.themeMode;

  const onboardingVersion =
    typeof obj.onboardingVersion === 'number' && Number.isFinite(obj.onboardingVersion)
      ? Math.max(0, Math.floor(obj.onboardingVersion))
      : 0;

  const readingInterests = Array.isArray(obj.readingInterests)
    ? obj.readingInterests.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];

  const liveInputLang =
    typeof obj.liveInputLang === 'string' && obj.liveInputLang.trim() ? obj.liveInputLang.trim() : 'auto';
  const liveOutputLang =
    typeof obj.liveOutputLang === 'string' && obj.liveOutputLang.trim() ? obj.liveOutputLang.trim() : language;

  return {
    language,
    uiLanguage,
    fontSizePx,
    themeMode,
    showArabic: typeof obj.showArabic === 'boolean' ? obj.showArabic : defaults.showArabic,
    keepAwake: typeof obj.keepAwake === 'boolean' ? obj.keepAwake : defaults.keepAwake,
    serverUrl: typeof obj.serverUrl === 'string' && obj.serverUrl.trim() ? obj.serverUrl.trim() : defaults.serverUrl,
    onboardingVersion,
    readingInterests,
    liveInputLang,
    liveOutputLang,
  };
}
