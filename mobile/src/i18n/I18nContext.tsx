import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { isRtlLanguage } from '../constants/languages';
import { useApp } from '../context/AppContext';
import { translateKey, type TranslationKey } from './index';

interface I18nContextValue {
  lang: string;
  isRtl: boolean;
  t: (key: TranslationKey | string, vars?: Record<string, string | number>) => string;
  setDraftUiLanguage: (code: string | null) => void;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  isRtl: false,
  t: (key, vars) => translateKey('en', key, vars),
  setDraftUiLanguage: () => {},
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const { preferences } = useApp();
  const [draftLang, setDraftLang] = useState<string | null>(null);
  const lang = draftLang || preferences.uiLanguage || preferences.language || 'en';
  const isRtl = isRtlLanguage(lang);

  const t = useCallback(
    (key: TranslationKey | string, vars?: Record<string, string | number>) => translateKey(lang, key, vars),
    [lang]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      isRtl,
      t,
      setDraftUiLanguage: setDraftLang,
    }),
    [lang, isRtl, t]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useT(): I18nContextValue {
  return useContext(I18nContext);
}
