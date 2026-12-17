import React from 'react';
import { FlaskConical, Home, Pill, Search, ShieldAlert, ShoppingBag, Stethoscope } from 'lucide-react';
import { assets } from '../assets/images';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';

/**
 * Custom 404 Page (rendered for any unknown route)
 */
export function NotFoundPage({ onOpenSearch }) {
  const { t } = useLanguage();

  return (
    <section className="section page-hero-surface">
      <div className="container">
        <div className="card error-state-card">
          <div className="error-state-card__content">
            <span className="eyebrow-badge">
              <ShieldAlert size={15} aria-hidden="true" />
              {t('notFound.badge')}
            </span>

            <h1 className="page-title">
              {t('notFound.titleLead')}{' '}
              <span className="text-accent">{t('notFound.titleAccent')}</span>
            </h1>

            <p className="section-subtitle">{t('notFound.subtitle')}</p>

            <div className="hero-cta-group">
              <AppLink to="/" className="btn btn--accent">
                <Home size={16} aria-hidden="true" />
                {t('common.backToHomepage')}
              </AppLink>

              <AppLink to="/products" className="btn btn--primary">
                <ShoppingBag size={16} aria-hidden="true" />
                {t('notFound.browseMeds')}
              </AppLink>

              {onOpenSearch && (
                <button type="button" className="btn btn--secondary" onClick={onOpenSearch}>
                  <Search size={16} aria-hidden="true" />
                  {t('notFound.searchBtn')}
                </button>
              )}
            </div>

            <div className="policy-pills" role="navigation" aria-label={t('nav.primaryAria')}>
              <AppLink to="/prescription-medicines" className="policy-pill-link">
                <Pill size={14} aria-hidden="true" />
                {t('common.uploadRx')}
              </AppLink>
              <AppLink to="/doctor-consultancy" className="policy-pill-link">
                <Stethoscope size={14} aria-hidden="true" />
                {t('nav.doctorConsultancy')}
              </AppLink>
              <AppLink to="/lab-tests" className="policy-pill-link">
                <FlaskConical size={14} aria-hidden="true" />
                {t('nav.labTests')}
              </AppLink>
              <AppLink to="/otc-health-products" className="policy-pill-link">
                {t('footer.link.otcGuidelines')}
              </AppLink>
              <AppLink to="/wellness-nutrition" className="policy-pill-link">
                {t('service.wellness-nutrition.title')}
              </AppLink>
              <AppLink to="/baby-care-products" className="policy-pill-link">
                {t('notFound.babyCare')}
              </AppLink>
            </div>
          </div>

          <div className="error-state-card__visual">
            <img
              src={assets.faqIllustration}
              alt={t('faq.imgAlt')}
              className="error-state-card__img"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
