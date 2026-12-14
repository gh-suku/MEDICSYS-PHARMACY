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
import { AppLink } from '../router/RouterContext';

function formatReadableDate(isoDate) {
  if (isoDate === '2026-12-14') return 'December 14, 2026';
  return isoDate || 'December 14, 2026';
}

/**
 * Indexable Health Tips Hub (`/health-tips`) and Individual Guides (`/health-tips/:slug`).
 * Provides crawlable AEO answers, structured key-facts tables, ordered action steps,
 * public health citations, and YMYL medical disclaimers.
 */
export function HealthTipPage({ slug = '' }) {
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
              { label: 'Home', to: '/' },
              { label: 'Health Tips', to: '/health-tips' },
              { label: 'Guide Not Found' },
            ]}
          />
          <div className="card catalog-empty-card">
            <h1 className="page-title">Health Guide Not Found</h1>
            <p className="section-subtitle">
              This wellness guide URL does not exist. Explore our four verified daily health guides below.
            </p>
            <div className="hero-cta-group">
              <AppLink to="/health-tips" className="btn btn--primary btn--sm">
                View All Health Guides
              </AppLink>
              <AppLink to="/" className="btn btn--secondary btn--sm">
                Back to Homepage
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
              { label: 'Home', to: '/' },
              { label: 'Health Tips & Guides' },
            ]}
          />

          <div className="policy-header">
            <span className="eyebrow-badge">
              <BookOpen size={15} aria-hidden="true" />
              Medicsys Wellness Library
            </span>
            <h1 className="page-title">
              Everyday <span className="text-accent">Health Tips &amp; Wellness Guides</span>
            </h1>
            <p className="section-subtitle">
              Practical nutrition, movement, hydration, and stress-care habits prepared for
              families in Satanpur, Samastipur with clear key-facts tables and public health citations.
            </p>
          </div>

          <div className="tips-hub-grid">
            {healthTipsList.map((tip) => (
              <article key={tip.id} className="card tips-hub-card">
                <div className="card-top-row">
                  <span className="icon-circle">
                    <IconGlyph name={tip.icon} size={22} />
                  </span>
                  <span className="card-pill-tag">{tip.tag}</span>
                </div>
                <h2 className="service-card__title">{tip.title}</h2>
                <p className="tip-row-card__desc">{tip.headlineQuestion}</p>
                <p className="benefit-card__desc">{tip.directAnswer}</p>
                <div className="tips-hub-card__footer">
                  <span className="aeo-updated-tag">
                    Updated {formatReadableDate(tip.lastUpdated)}
                  </span>
                  <AppLink to={tip.href} className="btn btn--primary btn--sm">
                    <span>Read Full Guide</span>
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

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Health Tips', to: '/health-tips' },
            { label: activeTip.title },
          ]}
        />

        <div className="policy-header">
          <div className="aeo-brief-card__top">
            <AppLink to="/health-tips" className="btn btn--secondary btn--sm">
              <ArrowLeft size={15} aria-hidden="true" />
              All Health Guides
            </AppLink>
            <span className="eyebrow-badge">
              <Calendar size={14} aria-hidden="true" />
              Last updated: {formatReadableDate(activeTip.lastUpdated)}
            </span>
          </div>

          <span className="eyebrow-badge">
            <IconGlyph name={activeTip.icon} size={15} />
            {activeTip.tag} Guide
          </span>

          <h1 className="page-title">{activeTip.title}</h1>
          <p className="section-subtitle">{activeTip.description}</p>
        </div>

        <div className="checkout-layout">
          <article className="checkout-main-col">
            <div className="card aeo-brief-card">
              <h2 className="aeo-brief-card__question">{activeTip.headlineQuestion}</h2>
              <p className="aeo-brief-card__answer">{activeTip.directAnswer}</p>
              <p className="policy-clause-card__body">{activeTip.fullNote}</p>
            </div>

            <div className="card policy-clause-card">
              <h2 className="policy-clause-card__title">Key Wellness Facts at a Glance</h2>
              <div className="aeo-key-facts__table-wrap">
                <table className="aeo-key-facts__table">
                  <tbody>
                    {activeTip.keyFacts.map((row) => (
                      <tr key={row.label}>
                        <th scope="row">{row.label}</th>
                        <td>{row.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card policy-clause-card">
              <h2 className="policy-clause-card__title">
                How to Practice {activeTip.title} Step by Step
              </h2>
              <ol className="aeo-steps-list">
                {activeTip.steps.map((step) => (
                  <li key={step.title} className="aeo-steps-list__item">
                    <strong>{step.title}: </strong>
                    <span>{step.detail}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="card policy-clause-card">
              <span className="admin-badge-dummy" style={{ width: 'fit-content' }}>
                <AlertTriangle size={14} aria-hidden="true" />
                Safety &amp; Clinical Boundary
              </span>
              <h2 className="policy-clause-card__title" style={{ marginTop: 'var(--space-xs)' }}>
                When Should You Consult a Doctor?
              </h2>
              <p className="policy-clause-card__body">{activeTip.whenToSeeDoctor}</p>
              <p className="aeo-disclaimer-text">{activeTip.disclaimer}</p>
            </div>

            <div className="card policy-clause-card">
              <h2 className="policy-clause-card__title">Authoritative Public Health References</h2>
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
                Medicsys Care Desk
              </span>
              <h2 className="auth-card__title">Need Clinical Guidance in Satanpur?</h2>
              <p className="benefit-card__desc">
                Speak with a doctor or schedule preventive blood tests at {companyInfo.brandName},{' '}
                {companyInfo.locality}.
              </p>
              <div className="aeo-sidebar-actions">
                <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
                  Book Doctor Consultancy
                </AppLink>
                <AppLink to="/lab-tests" className="btn btn--accent btn--sm">
                  Book Lab Tests
                </AppLink>
                <AppLink to="/wellness-nutrition" className="btn btn--secondary btn--sm">
                  Wellness &amp; Nutrition Guide
                </AppLink>
              </div>
            </div>

            <div className="card policy-governance-card">
              <h2 className="auth-card__title">More Everyday Health Tips</h2>
              <ul className="aeo-related-list">
                {otherTips.map((item) => (
                  <li key={item.id}>
                    <AppLink to={item.href} className="service-card__link">
                      <span>{item.title}</span>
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
