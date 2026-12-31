import { en, type LocaleDict, type TranslationKey } from './locales/en';
import { ar } from './locales/ar';
import { ur } from './locales/ur';
import { bn } from './locales/bn';
import { tr } from './locales/tr';
import { uz } from './locales/uz';
import { fr } from './locales/fr';
import { zh } from './locales/zh';
import { zhTW } from './locales/zh-TW';
import { id } from './locales/id';
import { so } from './locales/so';

export type { TranslationKey, LocaleDict };

export const LOCALES: Record<string, LocaleDict> = {
  en,
  ar,
  ur,
  bn,
  tr,
  uz,
  fr,
  zh,
  'zh-TW': zhTW,
  id,
  so,
};

export function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      return String(vars[key]);
    }
    return match;
  });
}

export function translateKey(
  lang: string,
  key: TranslationKey | string,
  vars?: Record<string, string | number>
): string {
  const dict = LOCALES[lang] || en;
  const raw = (dict as Record<string, string | undefined>)[key] ?? (en as Record<string, string>)[key] ?? key;
  return interpolate(raw, vars);
}
