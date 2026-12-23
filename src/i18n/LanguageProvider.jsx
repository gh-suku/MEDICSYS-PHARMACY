import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { enMessages } from './en.js';
import {
  createTranslator,
  DEFAULT_LANGUAGE,
  DEVANAGARI_FONT_URL,
  LANGUAGE_META,
  loadSavedLanguage,
  normalizeLanguage,
  saveLanguagePreference,
} from './languages.js';

const loadedDictionaries = new Map([[DEFAULT_LANGUAGE, enMessages]]);

const dictionaryLoaders = {
  hi: () => import('./hi.js').then((mod) => mod.hiMessages),
  hinglish: () => import('./hinglish.js').then((mod) => mod.hinglishMessages),
};

async function loadDictionaryForLanguage(code) {
  const normalized = normalizeLanguage(code);
  if (loadedDictionaries.has(normalized)) {
    return loadedDictionaries.get(normalized);
  }
  const loader = dictionaryLoaders[normalized];
  if (!loader) {
    return enMessages;
  }
  const dict = await loader();
  loadedDictionaries.set(normalized, dict || enMessages);
  return loadedDictionaries.get(normalized);
}

function ensureDevanagariFontLoaded() {
  if (typeof document === 'undefined' || !document.head) return;
  if (document.head.querySelector('link[data-medicsys-font="devanagari"]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = DEVANAGARI_FONT_URL;
  link.dataset.medicsysFont = 'devanagari';
  document.head.appendChild(link);
}

function syncDocumentLanguage(code) {
  if (typeof document === 'undefined' || !document.documentElement) return;
  const normalized = normalizeLanguage(code);
  const meta = LANGUAGE_META[normalized] || LANGUAGE_META[DEFAULT_LANGUAGE];
  document.documentElement.lang = meta.htmlLang;
  document.documentElement.setAttribute('data-language', normalized);
  if (normalized === 'hi') {
    ensureDevanagariFontLoaded();
  }
}

const defaultTranslate = createTranslator(enMessages, enMessages);

const LanguageContext = createContext({
  language: DEFAULT_LANGUAGE,
  isSwitching: false,
  setLanguage: () => {},
  t: defaultTranslate,
});

/**
 * Zero-dependency LanguageProvider supporting English (default/SSR fallback),
 * Hindi (Devanagari, lazy-loaded + on-demand Noto Sans Devanagari font),
 * and Hinglish (lazy-loaded).
 */
export function LanguageProvider({ initialLanguage = DEFAULT_LANGUAGE, children }) {
  const safeInitial = normalizeLanguage(initialLanguage);
  const [language, setLanguageState] = useState(safeInitial);
  const [messages, setMessages] = useState(
    () => loadedDictionaries.get(safeInitial) || enMessages
  );
  const [isSwitching, setIsSwitching] = useState(false);
  const reqSeqRef = useRef(0);

  const applyLanguage = useCallback(async (nextCode, { persist = true } = {}) => {
    const normalized = normalizeLanguage(nextCode);
    const seq = ++reqSeqRef.current;

    if (persist) {
      saveLanguagePreference(normalized);
    }

    if (loadedDictionaries.has(normalized)) {
      if (reqSeqRef.current !== seq) return;
      setMessages(loadedDictionaries.get(normalized));
      setLanguageState(normalized);
      syncDocumentLanguage(normalized);
      setIsSwitching(false);
      return;
    }

    setIsSwitching(true);
    try {
      const dict = await loadDictionaryForLanguage(normalized);
      if (reqSeqRef.current !== seq) return;
      setMessages(dict);
      setLanguageState(normalized);
      syncDocumentLanguage(normalized);
    } catch {
      if (reqSeqRef.current !== seq) return;
      setMessages(enMessages);
      setLanguageState(DEFAULT_LANGUAGE);
      syncDocumentLanguage(DEFAULT_LANGUAGE);
    } finally {
      if (reqSeqRef.current === seq) {
        setIsSwitching(false);
      }
    }
  }, []);

  useEffect(() => {
    const saved = loadSavedLanguage();
    if (saved !== safeInitial) {
      applyLanguage(saved, { persist: false });
    } else {
      syncDocumentLanguage(saved);
    }
  }, [applyLanguage, safeInitial]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleStorage = (event) => {
      if (event.key === 'medicsys_language') {
        applyLanguage(event.newValue || DEFAULT_LANGUAGE, { persist: false });
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [applyLanguage]);

  const setLanguage = useCallback(
    (nextCode) => applyLanguage(nextCode, { persist: true }),
    [applyLanguage]
  );

  const activeMessages = language === DEFAULT_LANGUAGE ? enMessages : messages;
  const t = useMemo(() => createTranslator(activeMessages, enMessages), [activeMessages]);

  const value = useMemo(
    () => ({
      language,
      isSwitching,
      setLanguage,
      t,
    }),
    [language, isSwitching, setLanguage, t]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
