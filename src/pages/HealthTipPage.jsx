import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { IconGlyph } from '../components/IconGlyph';
import { companyInfo, healthTipsList } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';

function formatReadableDate(isoDate) {
  if (isoDate === '2026-12-14') return 'December 14, 2026';
  return isoDate || 'December 14, 2026';
}

/**
 * Indexable Health Tips Hub (`/health-tips`) and Individual Guides (`/health-tips/:slug`).
 */
export function HealthTipPage({ slug = '' }) {
  const { t } = useLanguage();
  const cleanSlug = String(slug || '').trim().toLowerCase();
  const activeTip = cleanSlug
    ? healthTipsList.find((item) => item.slug === cleanSlug || item.id === cleanSlug) || null
    : null;

  if (cleanSlug && !activeTip) {
    return (
      <section className="section page-hero-surface catalog-page-section">
        <div className="container">
          <Breadcrumbs
            items={[
              { label: t('common.home'), to: '/' },
              { label: t('common.healthTips'), to: '/health-tips' },
              { label: t('tipPage.notFoundCrumb') },
            ]}
          />
          <div className="card catalog-empty-card">
            <h1 className="page-title">{t('tipPage.notFoundTitle')}</h1>
            <p className="section-subtitle">{t('tipPage.notFoundDesc')}</p>
            <div className="hero-cta-group">
              <AppLink to="/health-tips" className="btn btn--primary btn--sm">
                {t('tipPage.viewAllGuides')}
              </AppLink>
              <AppLink to="/" className="btn btn--secondary btn--sm">
                {t('common.backToHomepage')}
              </AppLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!activeTip) {
    return (
      <section className="section page-hero-surface catalog-page-section">
        <div className="container">
          <Breadcrumbs
            items={[
              { label: t('common.home'), to: '/' },
              { label: t('tipPage.hubCrumb') },
            ]}
          />

          <div className="policy-header">
            <span className="eyebrow-badge">
              <BookOpen size={15} aria-hidden="true" />
              {t('tipPage.hubBadge')}
            </span>
            <h1 className="page-title">
              {t('tipPage.hubTitleLead')}{' '}
              <span className="text-accent">{t('tipPage.hubTitleAccent')}</span>
            </h1>
            <p className="section-subtitle">{t('tipPage.hubSubtitle')}</p>
          </div>

          <div className="tips-hub-grid">
            {healthTipsList.map((tip) => (
              <article key={tip.id} className="card tips-hub-card">
                <div className="card-top-row">
                  <span className="icon-circle">
                    <IconGlyph name={tip.icon} size={22} />
                  </span>
                  <span className="card-pill-tag">{t(`tip.${tip.id}.tag`)}</span>
                </div>
                <h2 className="service-card__title">{t(`tip.${tip.id}.title`)}</h2>
                <p className="tip-row-card__desc">{t(`tip.${tip.id}.q`)}</p>
                <p className="benefit-card__desc">{t(`tip.${tip.id}.answer`)}</p>
                <div className="tips-hub-card__footer">
                  <span className="aeo-updated-tag">
                    {t('tipPage.updated', { date: formatReadableDate(tip.lastUpdated) })}
                  </span>
                  <AppLink to={tip.href} className="btn btn--primary btn--sm">
                    <span>{t('tipPage.readFullGuide')}</span>
                    <ArrowRight size={15} aria-hidden="true" />
                  </AppLink>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    );
  }

  const otherTips = healthTipsList.filter((item) => item.id !== activeTip.id);
  const prefix = `tip.${activeTip.id}`;
  const tipTitle = t(`${prefix}.title`);

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: t('common.home'), to: '/' },
            { label: t('common.healthTips'), to: '/health-tips' },
            { label: tipTitle },
          ]}
        />

        <div className="policy-header">
          <div className="aeo-brief-card__top">
            <AppLink to="/health-tips" className="btn btn--secondary btn--sm">
              <ArrowLeft size={15} aria-hidden="true" />
              {t('tipPage.allGuides')}
            </AppLink>
            <span className="eyebrow-badge">
              <Calendar size={14} aria-hidden="true" />
              {t('common.lastUpdated', { date: formatReadableDate(activeTip.lastUpdated) })}
            </span>
          </div>

          <span className="eyebrow-badge">
            <IconGlyph name={activeTip.icon} size={15} />
            {t('tipPage.tagGuide', { tag: t(`${prefix}.tag`) })}
          </span>

          <h1 className="page-title">{tipTitle}</h1>
          <p className="section-subtitle">{t(`${prefix}.desc`)}</p>
        </div>

        <div className="checkout-layout">
          <article className="checkout-main-col">
            <div className="card aeo-brief-card">
              <h2 className="aeo-brief-card__question">{t(`${prefix}.q`)}</h2>
              <p className="aeo-brief-card__answer">{t(`${prefix}.answer`)}</p>
              <p className="policy-clause-card__body">{t(`${prefix}.note`)}</p>
            </div>

            <div className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('tipPage.keyFactsTitle')}</h2>
              <div className="aeo-key-facts__table-wrap">
                <table className="aeo-key-facts__table">
                  <tbody>
                    {activeTip.keyFacts.map((_, idx) => (
                      <tr key={idx}>
                        <th scope="row">{t(`${prefix}.kf${idx}L`)}</th>
                        <td>{t(`${prefix}.kf${idx}V`)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card policy-clause-card">
              <h2 className="policy-clause-card__title">
                {t('tipPage.stepsTitle', { title: tipTitle })}
              </h2>
              <ol className="aeo-steps-list">
                {activeTip.steps.map((_, idx) => (
                  <li key={idx} className="aeo-steps-list__item">
                    <strong>{t(`${prefix}.s${idx}T`)}: </strong>
                    <span>{t(`${prefix}.s${idx}D`)}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="card policy-clause-card">
              <span className="admin-badge-dummy" style={{ width: 'fit-content' }}>
                <AlertTriangle size={14} aria-hidden="true" />
                {t('tipPage.safetyBadge')}
              </span>
              <h2 className="policy-clause-card__title" style={{ marginTop: 'var(--space-xs)' }}>
                {t('tipPage.whenDoctorTitle')}
              </h2>
              <p className="policy-clause-card__body">{t(`${prefix}.doc`)}</p>
              <p className="aeo-disclaimer-text">{t(`${prefix}.disc`)}</p>
            </div>

            <div className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('tipPage.refsTitle')}</h2>
              <ul className="guide-bullet-list">
                {activeTip.references.map((ref) => (
                  <li key={ref.url}>
                    <ExternalLink size={15} className="text-primary-brand" aria-hidden="true" />
                    <a
                      href={ref.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nap-link"
                    >
                      {ref.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </article>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <ShieldCheck size={14} aria-hidden="true" />
                {t('tipPage.careDeskBadge')}
              </span>
              <h2 className="auth-card__title">{t('tipPage.careDeskTitle')}</h2>
              <p className="benefit-card__desc">
                {t('tipPage.careDeskDesc', {
                  brand: companyInfo.brandName,
                  locality: companyInfo.locality,
                })}
              </p>
              <div className="aeo-sidebar-actions">
                <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
                  {t('common.bookDoctor')}
                </AppLink>
                <AppLink to="/lab-tests" className="btn btn--accent btn--sm">
                  {t('common.bookLabTests')}
                </AppLink>
                <AppLink to="/wellness-nutrition" className="btn btn--secondary btn--sm">
                  {t('tipPage.wellnessGuideBtn')}
                </AppLink>
              </div>
            </div>

            <div className="card policy-governance-card">
              <h2 className="auth-card__title">{t('tipPage.moreTipsTitle')}</h2>
              <ul className="aeo-related-list">
                {otherTips.map((item) => (
                  <li key={item.id}>
                    <AppLink to={item.href} className="service-card__link">
                      <span>{t(`tip.${item.id}.title`)}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </AppLink>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
