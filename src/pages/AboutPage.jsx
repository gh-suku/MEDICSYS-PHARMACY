import React from 'react';
import { Award, CheckCircle2, FileCheck2, MapPin, ShieldCheck, Store, Truck } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LocalNapBlock } from '../components/LocalNapBlock';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';

/**
 * About Medicsys Pharmacy Page (`/about`).
 */
export function AboutPage() {
  const { t } = useLanguage();

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[{ label: t('common.home'), to: '/' }, { label: t('about.breadcrumb') }]}
        />

        <div className="policy-header">
          <span className="eyebrow-badge">
            <ShieldCheck size={15} aria-hidden="true" />
            {t('about.badge')}
          </span>

          <h1 className="page-title">
            {t('about.titleLead')}{' '}
            <span className="text-accent">{t('about.titleAccent')}</span> {t('about.titleTail')}
          </h1>

          <p className="section-subtitle">{t('about.subtitle')}</p>
        </div>

        <div className="policy-grid">
          <div className="policy-sections">
            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('about.s1Title')}</h2>
              <p className="policy-clause-card__body">
                {t('about.s1Body', {
                  address: companyInfo.address,
                  brand: companyInfo.brandName,
                  maxKm: DELIVERY_CONFIG.maxDistanceKm,
                  freeKm: DELIVERY_CONFIG.freeDistanceKm,
                  rate: DELIVERY_CONFIG.ratePerKmInr,
                })}
              </p>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('about.s2Title')}</h2>
              <p className="policy-clause-card__body">{t('about.s2Body')}</p>
              <ul className="checklist-grid" style={{ marginTop: 'var(--space-sm)' }}>
                <li className="checklist-item">
                  <CheckCircle2 size={16} className="text-primary-brand" aria-hidden="true" />
                  <span>{t('about.s2Li1')}</span>
                </li>
                <li className="checklist-item">
                  <CheckCircle2 size={16} className="text-primary-brand" aria-hidden="true" />
                  <span>{t('about.s2Li2')}</span>
                </li>
                <li className="checklist-item">
                  <CheckCircle2 size={16} className="text-primary-brand" aria-hidden="true" />
                  <span>{t('about.s2Li3')}</span>
                </li>
              </ul>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('about.s3Title')}</h2>
              <p className="policy-clause-card__body">
                {t('about.s3Body', { officer: companyInfo.grievanceOfficer.name })}
              </p>
              <div className="cart-summary-box" style={{ marginTop: 'var(--space-sm)' }}>
                {/* TODO(owner): Replace regulatory placeholders below with verified licence numbers */}
                <div className="auth-row-between">
                  <span className="benefit-card__desc">{t('about.regPharmacist')}</span>
                  <strong>{companyInfo.regulatory.pharmacistNameAndReg}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">{t('about.regLicence')}</span>
                  <strong>{companyInfo.regulatory.drugLicenceNumber}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">{t('nap.gstin')}</span>
                  <strong>{companyInfo.regulatory.gstin}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">{t('about.regGbp')}</span>
                  <strong>{companyInfo.regulatory.googleBusinessProfileUrl}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">{t('about.regYears')}</span>
                  <strong>{t('about.regYearsVal')}</strong>
                </div>
              </div>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('about.s4Title')}</h2>
              <p className="policy-clause-card__body">
                {t('about.s4Body', {
                  maxKm: DELIVERY_CONFIG.maxDistanceKm,
                  freeKm: DELIVERY_CONFIG.freeDistanceKm,
                  rate: DELIVERY_CONFIG.ratePerKmInr,
                })}
              </p>
              <div className="hero-cta-group" style={{ marginTop: 'var(--space-sm)' }}>
                <AppLink to="/products" className="btn btn--primary btn--sm">
                  {t('about.browseMeds')}
                </AppLink>
                <AppLink to="/doctor-consultancy" className="btn btn--secondary btn--sm">
                  {t('common.bookDoctor')}
                </AppLink>
                <AppLink to="/lab-tests" className="btn btn--secondary btn--sm">
                  {t('common.bookLabTests')}
                </AppLink>
                <AppLink to="/prescription-medicines" className="btn btn--secondary btn--sm">
                  {t('common.uploadRx')}
                </AppLink>
              </div>
            </article>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Store size={15} aria-hidden="true" />
                {t('about.sideNapBadge')}
              </span>
              <h2 className="footer-col__title">{t('about.sideNapTitle')}</h2>
              <LocalNapBlock showRegulatory />
              <div className="hero-cta-group" style={{ marginTop: 'var(--space-md)' }}>
                <AppLink to="/contact" className="btn btn--accent btn--sm">
                  <MapPin size={15} aria-hidden="true" />
                  <span>{t('about.viewMap')}</span>
                </AppLink>
              </div>
            </div>

            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Truck size={15} aria-hidden="true" />
                {t('about.sideDelBadge')}
              </span>
              <h2 className="footer-col__title">{t('about.sideDelTitle')}</h2>
              <p className="benefit-card__desc">
                {t('about.sideDelBody', {
                  street: companyInfo.streetAddress,
                  maxKm: DELIVERY_CONFIG.maxDistanceKm,
                  freeKm: DELIVERY_CONFIG.freeDistanceKm,
                  rate: DELIVERY_CONFIG.ratePerKmInr,
                })}
              </p>
              <div className="hero-cta-group" style={{ marginTop: 'var(--space-sm)' }}>
                <AppLink to="/shipping-policy" className="policy-pill-link">
                  <FileCheck2 size={14} aria-hidden="true" />
                  <span>{t('about.shippingPolicy')}</span>
                </AppLink>
                <AppLink to="/refund-policy" className="policy-pill-link">
                  <Award size={14} aria-hidden="true" />
                  <span>{t('about.refundPolicy')}</span>
                </AppLink>
                <AppLink to="/editorial-policy" className="policy-pill-link">
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>{t('about.editorialPolicy')}</span>
                </AppLink>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
