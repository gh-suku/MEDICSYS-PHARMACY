import { companyInfo } from '../data/siteData.js';

export const ANALYTICS_CONSENT_EVENT = 'medicsys:cookie-consent';
const COOKIE_PREFS_STORAGE_KEY = 'medicsys_cookie_consent';

const AI_REFERRER_PATTERNS = [
  { host: 'chatgpt.com', source: 'chatgpt' },
  { host: 'chat.openai.com', source: 'chatgpt' },
  { host: 'perplexity.ai', source: 'perplexity' },
  { host: 'claude.ai', source: 'claude' },
  { host: 'gemini.google.com', source: 'gemini' },
  { host: 'copilot.microsoft.com', source: 'copilot' },
];

let initializedId = '';
let aiReferrerRecorded = false;

export function isValidGa4MeasurementId(id) {
  return (
    typeof id === 'string' &&
    /^G-[A-Z0-9]{4,}$/i.test(id.trim()) &&
    !id.includes('[') &&
    !id.includes(']')
  );
}

export function isAnalyticsConsented() {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage?.getItem(COOKIE_PREFS_STORAGE_KEY);
    if (!raw) return false;
    return JSON.parse(raw)?.analytics === true;
  } catch {
    return false;
  }
}

export function detectAiReferrer(referrerUrl) {
  const raw = String(referrerUrl || '').trim();
  if (!raw) return null;
  try {
    const host = new URL(raw).hostname.toLowerCase();
    for (const rule of AI_REFERRER_PATTERNS) {
      if (host === rule.host || host.endsWith(`.${rule.host}`)) {
        return rule.source;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getMeasurementId(overrideId) {
  return String(overrideId || companyInfo.analytics?.ga4MeasurementId || '').trim();
}

export function initConsentAnalytics({
  measurementId,
  injectScript = true,
} = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { active: false, reason: 'ssr' };
  }
  if (!isAnalyticsConsented()) {
    return { active: false, reason: 'consent_required' };
  }

  const gaId = getMeasurementId(measurementId);
  if (!isValidGa4MeasurementId(gaId)) {
    return { active: false, reason: 'placeholder_measurement_id' };
  }

  if (!Array.isArray(window.dataLayer)) {
    window.dataLayer = [];
  }
  if (typeof window.gtag !== 'function') {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }

  if (initializedId !== gaId) {
    initializedId = gaId;
    window.gtag('js', new Date());
    window.gtag('config', gaId, {
      anonymize_ip: true,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });

    if (
      injectScript &&
      !document.head.querySelector(`script[data-medicsys-ga4="${gaId}"]`)
    ) {
      const s = document.createElement('script');
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaId)}`;
      s.setAttribute('data-medicsys-ga4', gaId);
      document.head.appendChild(s);
    }
  }

  if (!aiReferrerRecorded) {
    const aiSource = detectAiReferrer(document.referrer);
    if (aiSource) {
      aiReferrerRecorded = true;
      window.gtag('event', 'ai_referral', {
        ai_referrer_source: aiSource,
      });
    }
  }

  return { active: true, measurementId: gaId };
}

export function setupAnalyticsConsentListener({ measurementId, injectScript = true } = {}) {
  if (typeof window === 'undefined') return () => {};
  const sync = () => initConsentAnalytics({ measurementId, injectScript });
  sync();
  window.addEventListener(ANALYTICS_CONSENT_EVENT, sync);
  return () => window.removeEventListener(ANALYTICS_CONSENT_EVENT, sync);
}

/**
 * Privacy-safe GA4 event dispatcher. No-ops cleanly unless analytics consent is granted
 * and a valid GA4 Measurement ID is configured.
 */
export function trackEvent(eventName, params = {}, options = {}) {
  if (typeof window === 'undefined') {
    return { sent: false, reason: 'ssr' };
  }
  if (!isAnalyticsConsented()) {
    return { sent: false, reason: 'consent_declined' };
  }
  const initState = initConsentAnalytics({
    measurementId: options.measurementId,
    injectScript: options.injectScript ?? true,
  });
  if (!initState.active || typeof window.gtag !== 'function') {
    return { sent: false, reason: initState.reason };
  }

  const aiSource = detectAiReferrer(typeof document !== 'undefined' ? document.referrer : '');
  const safePayload = {
    ...(params && typeof params === 'object' ? params : {}),
    ...(aiSource ? { ai_referrer_source: aiSource } : {}),
  };
  window.gtag('event', eventName, safePayload);
  return { sent: true, eventName, payload: safePayload };
}

export function resetAnalyticsStateForTests() {
  initializedId = '';
  aiReferrerRecorded = false;
}
