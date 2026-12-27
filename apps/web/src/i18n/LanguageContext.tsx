import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Language, Translations } from './types.js';
import { en } from './en.js';
import { hi } from './hi.js';

const STORAGE_KEY = 'gatimaan-language';

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (keyPath: string, params?: Record<string, string | number>) => string;
  getServiceName: (service?: { code?: string; name?: string } | null) => string;
  getServiceDescription: (service?: { code?: string; description?: string | null } | null) => string;
  dictionary: Translations;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

const DICTIONARIES: Record<Language, Translations> = {
  en,
  hi,
};

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    if (typeof window === 'undefined') return 'en';
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'en' || stored === 'hi') {
        return stored;
      }
    } catch {
      // Ignore localStorage read errors
    }
    return 'en';
  });

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
      if (typeof document !== 'undefined') {
        document.documentElement.lang = lang;
      }
    } catch {
      // Ignore localStorage write errors
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language;
    }
  }, [language]);

  const dictionary = useMemo(() => DICTIONARIES[language] || en, [language]);

  /**
   * Translates a dot-notated key path (e.g. 'home.heroTitle', 'services.noWaiting')
   * with optional parameter interpolation (e.g. { count: 3, token: 'A024' }).
   */
  const t = useCallback(
    (keyPath: string, params?: Record<string, string | number>): string => {
      const keys = keyPath.split('.');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let value: any = dictionary;

      for (const k of keys) {
        if (value && typeof value === 'object' && k in value) {
          value = value[k];
        } else {
          // Fallback to English dictionary if key missing in current language
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          let fallback: any = en;
          for (const fk of keys) {
            if (fallback && typeof fallback === 'object' && fk in fallback) {
              fallback = fallback[fk];
            } else {
              return keyPath;
            }
          }
          value = fallback;
          break;
        }
      }

      if (typeof value !== 'string') {
        return keyPath;
      }

      if (params) {
        return value.replace(/\{(\w+)\}/g, (_, key) => {
          return key in params ? String(params[key]) : `{${key}}`;
        });
      }

      return value;
    },
    [dictionary]
  );

  /**
   * Safely gets the localized service name.
   * If Hindi is selected and a verified Hindi service title is available for the service code,
   * returns it; otherwise falls back to the backend service name.
   */
  const getServiceName = useCallback(
    (service?: { code?: string; name?: string } | null): string => {
      if (!service) return '';
      const codeUpper = (service.code || '').trim().toUpperCase();

      if (language === 'hi' && codeUpper && dictionary.serviceCatalog[codeUpper]?.name) {
        return dictionary.serviceCatalog[codeUpper].name;
      }

      return service.name || '';
    },
    [language, dictionary]
  );

  /**
   * Safely gets the localized service description.
   */
  const getServiceDescription = useCallback(
    (service?: { code?: string; description?: string | null } | null): string => {
      if (!service) return '';
      const codeUpper = (service.code || '').trim().toUpperCase();

      if (language === 'hi' && codeUpper && dictionary.serviceCatalog[codeUpper]?.description) {
        return dictionary.serviceCatalog[codeUpper].description;
      }

      return service.description || '';
    },
    [language, dictionary]
  );

  const contextValue = useMemo(
    () => ({
      language,
      setLanguage,
      t,
      getServiceName,
      getServiceDescription,
      dictionary,
    }),
    [language, setLanguage, t, getServiceName, getServiceDescription, dictionary]
  );

  return <LanguageContext.Provider value={contextValue}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}
