import React, { useState } from 'react';
import { Cookie, Settings2, ShieldCheck, X } from 'lucide-react';
import { AppLink } from '../router/RouterContext';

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
 * Interactive Cookie Consent Banner & Preference Manager Modal
 * Allows accepting all, essential-only, or customizing categories, and links
 * directly to /cookie-policy.
 */
export function CookieConsent({ isOpen, onClose, onSaved }) {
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
        aria-label="Cookie Consent Preferences"
        onClick={(e) => {
          if (e.target === e.currentTarget && onClose) onClose();
        }}
      >
        <div className="modal-panel">
          <div className="modal-header">
            <h3 className="modal-title">Cookie Consent &amp; Preferences</h3>
            <button
              type="button"
              className="icon-btn"
              aria-label="Close Cookie Preferences"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          </div>

          <p className="benefit-card__desc">
            Medicsys Pharmacy uses essential local browser storage for cart state and
            optional preferences to improve your storefront experience. Review full
            details in our{' '}
            <AppLink
              to="/cookie-policy"
              className="text-primary-brand"
              style={{ fontWeight: 600 }}
              onClick={onClose}
            >
              Cookie Policy
            </AppLink>
            .
          </p>

          <div className="tips-list">
            <div className="cart-item-row">
              <div>
                <div className="tip-row-card__title">Strictly Essential Cookies</div>
                <div className="tip-row-card__desc">
                  Required for navigation, security, and local cart/consent state.
                </div>
              </div>
              <span className="eyebrow-badge">Always Active</span>
            </div>

            <label className="cart-item-row" style={{ cursor: 'pointer' }}>
              <div>
                <div className="tip-row-card__title">Functional Preferences</div>
                <div className="tip-row-card__desc">
                  Remembers your profile preview and UI convenience settings locally.
                </div>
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
                <div className="tip-row-card__title">Analytics &amp; Insights</div>
                <div className="tip-row-card__desc">
                  Helps understand storefront navigation flow (inactive in preview).
                </div>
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
              Essential Only
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() =>
                commitPreferences({ essential: true, functional, analytics })
              }
            >
              Save Preferences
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
      aria-label="Cookie Consent Notice"
    >
      <div className="cookie-banner__inner">
        <div className="cookie-banner__info">
          <span className="icon-circle">
            <Cookie size={22} aria-hidden="true" />
          </span>
          <div>
            <h3 className="cookie-banner__title">
              Your Privacy Matters at Medicsys Pharmacy
            </h3>
            <p className="cookie-banner__desc">
              We use essential browser storage for cart &amp; interface continuity and
              optional cookies with your consent. Read our{' '}
              <AppLink to="/cookie-policy" className="text-primary-brand" style={{ fontWeight: 600 }}>
                Cookie Policy
              </AppLink>{' '}
              and{' '}
              <AppLink to="/privacy-policy" className="text-primary-brand" style={{ fontWeight: 600 }}>
                Privacy Policy
              </AppLink>
              .
            </p>
          </div>
        </div>

        {customizeMode ? (
          <div className="cookie-banner__custom">
            <label className="cookie-inline-toggle">
              <ShieldCheck size={15} className="text-primary-brand" />
              <span>Essential (On)</span>
            </label>
            <label className="cookie-inline-toggle">
              <input
                type="checkbox"
                checked={functional}
                onChange={(e) => setFunctional(e.target.checked)}
              />
              <span>Functional</span>
            </label>
            <label className="cookie-inline-toggle">
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
              />
              <span>Analytics</span>
            </label>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() =>
                commitPreferences({ essential: true, functional, analytics })
              }
            >
              Save Choices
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
              Customize
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() =>
                commitPreferences({ ...DEFAULT_PREFS, functional: false, analytics: false })
              }
            >
              Essential Only
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() =>
                commitPreferences({ essential: true, functional: true, analytics: true })
              }
            >
              Accept All
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
