import React from 'react';
import { ArrowLeft, Cookie, Mail, MapPin, ShieldCheck, UserCheck } from 'lucide-react';
import { POLICY_PAGES } from '../data/policiesData';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { Breadcrumbs } from '../components/Breadcrumbs';

const POLICY_NAV = [
  { path: '/privacy-policy', label: 'Privacy Policy' },
  { path: '/terms-and-conditions', label: 'Terms & Conditions' },
  { path: '/cookie-policy', label: 'Cookie Policy' },
  { path: '/refund-policy', label: 'Refund & Return Policy' },
  { path: '/shipping-policy', label: 'Shipping & Delivery' },
];

/**
 * Shared Regulatory & Policy Page Template
 */
export function PolicyPage({ routePath, onOpenCookiePrefs }) {
  const policy = POLICY_PAGES[routePath] || POLICY_PAGES['/privacy-policy'];

  return (
    <section className="section page-hero-surface">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: `${policy.titleLead} ${policy.titleAccent}` },
          ]}
        />
        <div className="policy-header">
          <AppLink to="/" className="btn btn--secondary btn--sm" style={{ width: 'fit-content' }}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Home
          </AppLink>

          <span className="eyebrow-badge">
            <ShieldCheck size={15} aria-hidden="true" />
            {policy.badge}
          </span>

          <h1 className="page-title">
            {policy.titleLead} <span className="text-accent">{policy.titleAccent}</span>
          </h1>

          <p className="section-subtitle">{policy.subtitle}</p>

          <div className="policy-pills" role="navigation" aria-label="All Pharmacy Policies">
            {POLICY_NAV.map((item) => (
              <AppLink
                key={item.path}
                to={item.path}
                className={`policy-pill-link ${
                  routePath === item.path ? 'policy-pill-link--active' : ''
                }`}
              >
                {item.label}
              </AppLink>
            ))}
          </div>
        </div>

        <div className="policy-grid">
          <div className="policy-sections">
            {policy.sections.map((section) => (
              <article key={section.heading} className="card policy-clause-card">
                <h2 className="policy-clause-card__title">{section.heading}</h2>
                <p className="policy-clause-card__body">{section.body}</p>
              </article>
            ))}

            {policy.hasConsentTrigger && (
              <div className="card policy-clause-card">
                <h2 className="policy-clause-card__title">Update Your Cookie Preferences</h2>
                <p className="policy-clause-card__body">
                  Open the Medicsys Pharmacy consent manager to update functional or
                  analytics cookie settings saved in your browser.
                </p>
                <div style={{ marginTop: 'var(--space-sm)' }}>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={onOpenCookiePrefs}
                  >
                    <Cookie size={16} aria-hidden="true" />
                    Open Cookie Consent Settings
                  </button>
                </div>
              </div>
            )}
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <UserCheck size={15} aria-hidden="true" />
                Governance &amp; Support
              </span>

              <h3 className="benefit-card__title">Grievance Officer</h3>
              <p className="benefit-card__desc">
                <strong>{companyInfo.grievanceOfficer.name}</strong>
                <br />
                {companyInfo.grievanceOfficer.title} &mdash; {companyInfo.brandName}
              </p>

              <div className="governance-details">
                <div className="governance-row">
                  <Mail size={16} className="text-primary-brand" aria-hidden="true" />
                  <a href={`mailto:${companyInfo.grievanceOfficer.email}`}>
                    {companyInfo.grievanceOfficer.email}
                  </a>
                </div>
                <div className="governance-row">
                  <Mail size={16} className="text-primary-brand" aria-hidden="true" />
                  <a href={`mailto:${companyInfo.supportEmail}`}>
                    {companyInfo.supportEmail} ({companyInfo.supportHours})
                  </a>
                </div>
                <div className="governance-row">
                  <MapPin size={16} className="text-primary-brand" aria-hidden="true" />
                  <span>{companyInfo.address}</span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
