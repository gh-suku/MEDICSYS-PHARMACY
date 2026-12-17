export const LANGUAGE_STORAGE_KEY = 'medicsys_language';
export const DEFAULT_LANGUAGE = 'en';
export const SUPPORTED_LANGUAGES = ['en', 'hi', 'hinglish'];

export const DEVANAGARI_FONT_URL =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+Devanagari:wght@400;500;600;700;800&display=swap';

export const LANGUAGE_OPTIONS = [
  {
    code: 'en',
    label: 'English',
    shortLabel: 'EN',
    ariaLabel: 'Switch language to English',
    htmlLang: 'en-IN',
  },
  {
    code: 'hi',
    label: 'हिन्दी',
    shortLabel: 'हिं',
    ariaLabel: 'भाषा हिन्दी में बदलें',
    htmlLang: 'hi-IN',
  },
  {
    code: 'hinglish',
    label: 'Hinglish',
    shortLabel: 'Hin',
    ariaLabel: 'Language Hinglish mein badlein',
    htmlLang: 'hi-Latn-IN',
  },
];

export const LANGUAGE_META = Object.fromEntries(
  LANGUAGE_OPTIONS.map((opt) => [opt.code, opt])
);

export function normalizeLanguage(value) {
  const clean = String(value || '').trim().toLowerCase();
  if (clean === 'hi' || clean === 'hindi') return 'hi';
  if (clean === 'hinglish' || clean === 'hi-latn' || clean === 'hi-latn-in') return 'hinglish';
  return DEFAULT_LANGUAGE;
}

export function loadSavedLanguage() {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    const raw = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (!raw) return DEFAULT_LANGUAGE;
    return normalizeLanguage(raw);
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function saveLanguagePreference(code) {
  const normalized = normalizeLanguage(code);
  if (typeof window === 'undefined') return normalized;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage restrictions in private browsing contexts
  }
  try {
    if (typeof CustomEvent === 'function') {
      window.dispatchEvent(
        new CustomEvent('medicsys:language-change', { detail: { language: normalized } })
      );
    }
  } catch {
    // Ignore custom event failures in minimal environments
  }
  return normalized;
}

export function formatTemplate(template, vars = null) {
  const str = typeof template === 'string' ? template : '';
  if (!vars || typeof vars !== 'object') return str;
  return str.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(vars, key) && vars[key] !== undefined && vars[key] !== null) {
      return String(vars[key]);
    }
    return match;
  });
}

export function createTranslator(messages = {}, fallbackMessages = {}) {
  return function translate(key, vars = null) {
    const raw = Object.prototype.hasOwnProperty.call(messages, key)
      ? messages[key]
      : Object.prototype.hasOwnProperty.call(fallbackMessages, key)
        ? fallbackMessages[key]
        : key;
    return formatTemplate(raw, vars);
  };
}
