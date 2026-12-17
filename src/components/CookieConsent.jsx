import React, { useState } from 'react';
import { Cookie, Globe, Settings2, ShieldCheck, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { LanguageSwitcher } from './LanguageSwitcher';

const STORAGE_KEY = 'medicsys_cookie_consent';

const DEFAULT_PREFS = {
  essential: true,
  functional: true,
  analytics: false,
  savedAt: null,
};

export function loadCookiePrefs() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveCookiePrefs(prefs) {
  const payload = { ...prefs, essential: true, savedAt: new Date().toISOString() };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage restriction errors in private contexts
  }
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('medicsys:cookie-consent', { detail: payload }));
    }
  } catch {
    // Ignore custom event errors in minimal SSR mocks
  }
  return payload;
}

/**
 * Interactive Language + Cookie Consent Banner & Preference Manager Modal
 * First-time visitors answer two quick questions in one clean bottom banner:
 * 1. Choose language (English | हिन्दी | Hinglish) — live-updates the storefront immediately
 * 2. Cookie consent (Customize / Essential Only / Accept All)
 */
export function CookieConsent({ isOpen, onClose, onSaved }) {
  const { t } = useLanguage();
  const [existing, setExisting] = useState(() => loadCookiePrefs());
  const [customizeMode, setCustomizeMode] = useState(false);
  const [functional, setFunctional] = useState(() => existing?.functional ?? true);
  const [analytics, setAnalytics] = useState(() => existing?.analytics ?? false);

  const shouldShowBanner = !existing && !isOpen;

  const commitPreferences = (prefs) => {
    const saved = saveCookiePrefs(prefs);
    setExisting(saved);
    setCustomizeMode(false);
    if (onSaved) onSaved(saved);
    if (onClose) onClose();
  };

  if (isOpen) {
    return (
      <div
        className="overlay-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={t('cookie.modalAria')}
        onClick={(e) => {
          if (e.target === e.currentTarget && onClose) onClose();
        }}
      >
        <div className="modal-panel">
          <div className="modal-header">
            <h3 className="modal-title">{t('cookie.modalTitle')}</h3>
            <button
              type="button"
              className="icon-btn"
              aria-label={t('cookie.closeAria')}
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>

          <p className="benefit-card__desc">
            {t('cookie.modalDescLead')}{' '}
            <AppLink
              to="/cookie-policy"
              className="text-primary-brand"
              style={{ fontWeight: 600 }}
              onClick={onClose}
            >
              {t('cookie.cookiePolicy')}
            </AppLink>
            .
          </p>

          <div className="tips-list">
            <div className="cart-item-row cookie-lang-modal-row">
              <div>
                <div className="tip-row-card__title">{t('account.langRowTitle')}</div>
                <div className="tip-row-card__desc">{t('account.langRowDesc')}</div>
              </div>
              <LanguageSwitcher variant="panel" showIcon={false} />
            </div>

            <div className="cart-item-row">
              <div>
                <div className="tip-row-card__title">{t('cookie.essentialTitle')}</div>
                <div className="tip-row-card__desc">{t('cookie.essentialDesc')}</div>
              </div>
              <span className="eyebrow-badge">{t('cookie.alwaysActive')}</span>
            </div>

            <label className="cart-item-row" style={{ cursor: 'pointer' }}>
              <div>
                <div className="tip-row-card__title">{t('cookie.functionalTitle')}</div>
                <div className="tip-row-card__desc">{t('cookie.functionalDesc')}</div>
              </div>
              <input
                type="checkbox"
                checked={functional}
                onChange={(e) => setFunctional(e.target.checked)}
                className="consent-checkbox"
              />
            </label>

            <label className="cart-item-row" style={{ cursor: 'pointer' }}>
              <div>
                <div className="tip-row-card__title">{t('cookie.analyticsTitle')}</div>
                <div className="tip-row-card__desc">{t('cookie.analyticsDesc')}</div>
              </div>
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className="consent-checkbox"
              />
            </label>
          </div>

          <div className="cookie-actions-row">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() =>
                commitPreferences({ essential: true, functional: false, analytics: false })
              }
            >
              {t('cookie.essentialOnly')}
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() =>
                commitPreferences({ essential: true, functional, analytics })
              }
            >
              {t('cookie.savePrefs')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!shouldShowBanner) return null;

  return (
    <aside
      className="cookie-banner"
      role="region"
      aria-label={t('cookie.bannerAria')}
    >
      <div className="cookie-banner__lang-row">
        <div className="cookie-banner__lang-label">
          <Globe size={15} className="text-primary-brand" aria-hidden="true" />
          <span>{t('lang.choosePrompt')}</span>
          <span className="cookie-banner__lang-hint">{t('lang.helperHint')}</span>
        </div>
        <LanguageSwitcher variant="banner" showIcon={false} />
      </div>

      <div className="cookie-banner__inner">
        <div className="cookie-banner__info">
          <span className="icon-circle">
            <Cookie size={22} aria-hidden="true" />
          </span>
          <div>
            <h3 className="cookie-banner__title">{t('cookie.bannerTitle')}</h3>
            <p className="cookie-banner__desc">
              {t('cookie.bannerDescLead')}{' '}
              <AppLink to="/cookie-policy" className="text-primary-brand" style={{ fontWeight: 600 }}>
                {t('cookie.cookiePolicy')}
              </AppLink>{' '}
              {t('cookie.andWord')}{' '}
              <AppLink to="/privacy-policy" className="text-primary-brand" style={{ fontWeight: 600 }}>
                {t('cookie.privacyPolicy')}
              </AppLink>
              .
            </p>
          </div>
        </div>

        {customizeMode ? (
          <div className="cookie-banner__custom">
            <label className="cookie-inline-toggle">
              <ShieldCheck size={15} className="text-primary-brand" />
              <span>{t('cookie.essentialShort')}</span>
            </label>
            <label className="cookie-inline-toggle">
              <input
                type="checkbox"
                checked={functional}
                onChange={(e) => setFunctional(e.target.checked)}
              />
              <span>{t('cookie.functionalShort')}</span>
            </label>
            <label className="cookie-inline-toggle">
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
              />
              <span>{t('cookie.analyticsShort')}</span>
            </label>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() =>
                commitPreferences({ essential: true, functional, analytics })
              }
            >
              {t('cookie.saveChoices')}
            </button>
          </div>
        ) : (
          <div className="cookie-banner__actions">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setCustomizeMode(true)}
            >
              <Settings2 size={15} aria-hidden="true" />
              {t('cookie.customize')}
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() =>
                commitPreferences({ ...DEFAULT_PREFS, functional: false, analytics: false })
              }
            >
              {t('cookie.essentialOnly')}
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() =>
                commitPreferences({ essential: true, functional: true, analytics: true })
              }
            >
              {t('cookie.acceptAll')}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
