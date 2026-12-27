import React from 'react';
import { useLanguage } from '../../i18n/index.js';

interface LanguageSwitcherProps {
  variant?: 'header' | 'strip' | 'compact';
  className?: string;
}

export function LanguageSwitcher({ variant = 'header', className = '' }: LanguageSwitcherProps) {
  const { language, setLanguage, t } = useLanguage();

  if (variant === 'strip') {
    return (
      <div
        className={`flex items-center bg-slate-800 border border-slate-700 rounded-md p-0.5 ${className}`}
        role="group"
        aria-label={t('common.changeLanguageAria')}
      >
        <button
          type="button"
          onClick={() => setLanguage('en')}
          aria-pressed={language === 'en'}
          className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
            language === 'en'
              ? 'bg-slate-700 text-white shadow-2xs'
              : 'text-slate-300 hover:text-white'
          }`}
          title="Switch language to English"
        >
          English
        </button>
        <button
          type="button"
          onClick={() => setLanguage('hi')}
          aria-pressed={language === 'hi'}
          className={`px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
            language === 'hi'
              ? 'bg-slate-700 text-white shadow-2xs'
              : 'text-slate-300 hover:text-white'
          }`}
          title="भाषा बदलकर हिंदी करें"
        >
          हिंदी
        </button>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center rounded-lg bg-slate-100 p-0.5 border border-slate-200/80 shadow-2xs ${className}`}
      role="group"
      aria-label={t('common.changeLanguageAria')}
    >
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={language === 'en'}
        className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
          language === 'en'
            ? 'bg-white text-slate-950 shadow-xs'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
        }`}
        title="Switch language to English"
      >
        English
      </button>
      <button
        type="button"
        onClick={() => setLanguage('hi')}
        aria-pressed={language === 'hi'}
        className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer font-sans ${
          language === 'hi'
            ? 'bg-white text-slate-950 shadow-xs'
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
        }`}
        title="भाषा बदलकर हिंदी करें"
      >
        हिंदी
      </button>
    </div>
  );
}
