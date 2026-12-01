import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_APP_LANGUAGE,
  getNextAppLanguage,
  getSavedAppLanguage,
  persistAppLanguage,
  translateText,
  type AppLanguage,
} from './i18nHelpers';

export type { AppLanguage };

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (next: AppLanguage) => void;
  toggleLang: () => void;
  t: (idText: string, enText: string) => string;
}

const LanguageContext = createContext<LanguageContextValue>({
  lang: DEFAULT_APP_LANGUAGE,
  setLang: () => {},
  toggleLang: () => {},
  t: (idText: string) => idText,
});

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<AppLanguage>(() => getSavedAppLanguage());

  useEffect(() => {
    persistAppLanguage(lang);
  }, [lang]);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => getNextAppLanguage(prev));
  }, []);

  const t = useCallback(
    (idText: string, enText: string) => translateText(lang, idText, enText),
    [lang]
  );

  const value = useMemo(
    () => ({
      lang,
      setLang,
      toggleLang,
      t,
    }),
    [lang, setLang, toggleLang, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useAppLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
