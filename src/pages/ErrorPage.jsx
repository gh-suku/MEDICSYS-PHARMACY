import React from 'react';
import { AlertTriangle, Home, Mail, RefreshCw } from 'lucide-react';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';

/**
 * Custom Error Page (used by React ErrorBoundary and /error preview route)
 */
export function ErrorPage({
  code = '500',
  title,
  message,
  onRetry,
}) {
  const { t } = useLanguage();
  const resolvedTitle = title || t('error.defaultTitle');
  const resolvedMessage = message || t('error.defaultMessage');
  const words = resolvedTitle.split(' ');
  const lead = words.slice(0, -1).join(' ');
  const accent = words.slice(-1)[0] || '';

  return (
    <section className="section page-hero-surface">
      <div className="container">
        <div className="card error-state-card">
          <div className="error-state-card__content">
            <span className="eyebrow-badge">
              <AlertTriangle size={15} aria-hidden="true" />
              {t('error.badge', { code })}
            </span>

            <h1 className="page-title">
              {lead ? `${lead} ` : ''}
              <span className="text-accent">{accent}</span>
            </h1>

            <p className="section-subtitle">{resolvedMessage}</p>

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--accent"
                onClick={onRetry || (() => window.location.reload())}
              >
                <RefreshCw size={16} aria-hidden="true" />
                {t('error.tryAgain')}
              </button>

              <AppLink to="/" className="btn btn--primary">
                <Home size={16} aria-hidden="true" />
                {t('error.returnHome')}
              </AppLink>

              <a href={`mailto:${companyInfo.supportEmail}`} className="btn btn--secondary">
                <Mail size={16} aria-hidden="true" />
                {companyInfo.supportEmail}
              </a>
            </div>
          </div>

          <div className="error-state-card__meta-box">
            <h2 className="benefit-card__title">{t('error.assistTitle')}</h2>
            <p className="benefit-card__desc">
              {t('error.supportDesk')} <strong>{companyInfo.supportEmail}</strong>
            </p>
            <p className="benefit-card__desc">
              {t('footer.grievanceOfficer')} <strong>{companyInfo.grievanceOfficer.name}</strong> (
              {companyInfo.grievanceOfficer.email})
            </p>
            <p className="benefit-card__desc">
              {t('error.location')} {companyInfo.address}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
