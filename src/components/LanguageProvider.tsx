'use client';

import React, {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

// --- Types ---
export type Language = 'hans' | 'hant';
type ConverterFn = (text: string) => string;

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  convert: (text: string) => string;
  isConverterLoading: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(
  undefined,
);

const STORAGE_KEY = 'lunatv_language_pref';

let cachedConverter: ConverterFn | null = null;
let converterPromise: Promise<ConverterFn> | null = null;

async function loadHantConverter(): Promise<ConverterFn> {
  if (cachedConverter) return cachedConverter;
  if (!converterPromise) {
    converterPromise = import('opencc-js/cn2t')
      .then((OpenCC) => {
        const fn = OpenCC.Converter({ from: 'cn', to: 'hk' });
        cachedConverter = fn;
        return fn;
      })
      .catch((error) => {
        converterPromise = null;
        throw error;
      });
  }
  return converterPromise;
}

// --- Helpers ---
function applyHtmlLang(lang: Language) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang === 'hans' ? 'zh-Hans' : 'zh-Hant';
}

function detectBrowserLanguage(): Language {
  if (typeof navigator === 'undefined') return 'hans';

  const list = (
    navigator.languages?.length ? navigator.languages : [navigator.language]
  ).filter(Boolean);

  for (const lang of list) {
    const lower = lang.toLowerCase();
    if (
      lower.includes('zh-tw') ||
      lower.includes('zh-hk') ||
      lower.includes('zh-mo') ||
      lower.includes('hant')
    ) {
      return 'hant';
    }
    if (lower.includes('zh-cn') || lower.includes('hans')) {
      return 'hans';
    }
  }
  return 'hans';
}

// --- Provider ---
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>('hans');
  const [converterReady, setConverterReady] = useState<boolean>(() =>
    Boolean(cachedConverter),
  );
  const [isConverterLoading, setIsConverterLoading] = useState(false);

  // --- Initial Setup & Sync ---
  useEffect(() => {
    let initial: Language | null = null;
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'hans' || stored === 'hant') initial = stored;
    } catch {
      /* ignore */
    }

    if (!initial) initial = detectBrowserLanguage();

    setLanguageState(initial);
    applyHtmlLang(initial);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      /* ignore */
    }
    applyHtmlLang(language);
  }, [language]);

  useEffect(() => {
    if (language !== 'hant') return;
    if (cachedConverter) {
      setConverterReady(true);
      setIsConverterLoading(false);
      return;
    }
    let active = true;
    setIsConverterLoading(true);
    loadHantConverter()
      .then(() => {
        if (!active) return;
        setConverterReady(true);
        setIsConverterLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setIsConverterLoading(false);
      });
    return () => {
      active = false;
    };
  }, [language]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      if (e.newValue === 'hans' || e.newValue === 'hant') {
        setLanguageState(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
  }, []);

  const convert = useCallback(
    (text: string) => {
      if (!text) return '';
      if (language === 'hans' || !converterReady || !cachedConverter) {
        return text;
      }
      try {
        return cachedConverter(text);
      } catch {
        return text;
      }
    },
    [language, converterReady],
  );

  const value = useMemo(
    () => ({ language, setLanguage, convert, isConverterLoading }),
    [language, setLanguage, convert, isConverterLoading],
  );

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};
