import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileCheck2,
  ShieldCheck,
} from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';

const AUTHORITATIVE_SOURCES = [
  {
    name: 'Central Drugs Standard Control Organization (CDSCO)',
    purpose: 'Indian pharmaceutical regulatory standards, drug approvals, and Schedule H/H1/X classifications.',
    url: 'https://cdsco.gov.in/',
  },
  {
    name: 'Ministry of Health & Family Welfare (MoHFW), India',
    purpose: 'National public health advisories, seasonal illness care, ORS hydration, and clinic hygiene standards.',
    url: 'https://www.mohfw.gov.in/',
  },
  {
    name: 'National Health Portal of India (NHP)',
    purpose: 'Citizen-focused health education on preventive care, nutrition, and diagnostic monitoring.',
    url: 'https://www.nhp.gov.in/',
  },
  {
    name: 'Indian Council of Medical Research (ICMR / ICMR-NIN)',
    purpose: 'Dietary Guidelines for Indians, preventive screening guidance, and evidence reviews.',
    url: 'https://www.icmr.gov.in/',
  },
  {
    name: 'World Health Organization (WHO)',
    purpose: 'Global clinical reference for physical activity targets, oral rehydration therapy, and rational medicine use.',
    url: 'https://www.who.int/',
  },
];

/**
 * Editorial, Medical Review & E-E-A-T Sourcing Policy Page (`/editorial-policy`).
 */
export function EditorialPolicyPage() {
  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[
            { label: 'Home', to: '/' },
            { label: 'Editorial & E-E-A-T Policy' },
          ]}
        />

        <div className="policy-header">
          <div className="aeo-brief-card__top">
            <span className="eyebrow-badge">
              <ShieldCheck size={15} aria-hidden="true" />
              YMYL Accuracy &amp; Editorial Governance
            </span>
            <span className="eyebrow-badge">
              <Calendar size={14} aria-hidden="true" />
              Last updated: December 14, 2026
            </span>
          </div>

          <h1 className="page-title">
            Editorial &amp; <span className="text-accent">Medical Information Policy</span>
          </h1>

          <p className="section-subtitle">
            How Medicsys Pharmacy writes, verifies, dates, and cites product guidance, wellness
            articles, OTC dosing checklists, and diagnostic service descriptions for patients in
            Satanpur, Samastipur, Bihar.
          </p>
        </div>

        <div className="policy-grid">
          <div className="policy-sections">
            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">1. Authorship &amp; Pharmacist Accountability</h2>
              <p className="policy-clause-card__body">
                Every service guide, OTC checklist, and daily wellness page published on
                medicsyspharmacy.in is prepared by the {companyInfo.brandName} Care Team in
                accordance with Indian pharmacy dispensing standards at {companyInfo.address}.
              </p>
              <div className="cart-summary-box" style={{ marginTop: 'var(--space-sm)' }}>
                {/* TODO(owner): Update regulatory credential placeholders once issued/uploaded */}
                <div className="auth-row-between">
                  <span className="benefit-card__desc">Supervising Pharmacist &amp; Reg. No.</span>
                  <strong>{companyInfo.regulatory.pharmacistNameAndReg}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">Retail Drug Licence No.</span>
                  <strong>{companyInfo.regulatory.drugLicenceNumber}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">Content Update Cycle</span>
                  <strong>Reviewed when clinical guidance or stock policies change</strong>
                </div>
              </div>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">2. Evidence Sourcing &amp; Authoritative Citations</h2>
              <p className="policy-clause-card__body">
                We cross-check general wellness recommendations, nutrition ratios, ORS instructions,
                and safety red flags against primary public health authorities and link directly to
                them from health guides:
              </p>
              <ul className="guide-bullet-list" style={{ marginTop: 'var(--space-sm)' }}>
                {AUTHORITATIVE_SOURCES.map((src) => (
                  <li key={src.url}>
                    <ExternalLink size={15} className="text-primary-brand" aria-hidden="true" />
                    <div>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="nap-link"
                      >
                        {src.name}
                      </a>
                      <div className="benefit-card__desc">{src.purpose}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">3. Prescription Safety &amp; Promotional Neutrality</h2>
              <ul className="guide-bullet-list">
                <li>
                  <CheckCircle2 size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>
                    We never advertise Schedule H, H1, or X prescription medicines with promotional
                    discount banners or claims of guaranteed cures.
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>
                    Regulated Rx items always display explicit &ldquo;Prescription Required&rdquo;
                    status and require licensed pharmacist review of a valid registered doctor&apos;s
                    prescription before counter pickup or Satanpur home delivery.
                  </span>
                </li>
                <li>
                  <CheckCircle2 size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>
                    We never publish synthetic customer reviews, invented star ratings, or fabricated
                    physician credentials.
                  </span>
                </li>
              </ul>
            </article>

            <article className="card policy-clause-card">
              <span className="admin-badge-dummy" style={{ width: 'fit-content' }}>
                <AlertTriangle size={14} aria-hidden="true" />
                Medical Advice Disclaimer
              </span>
              <h2 className="policy-clause-card__title" style={{ marginTop: 'var(--space-xs)' }}>
                4. Educational Scope &amp; Emergency Care
              </h2>
              <p className="policy-clause-card__body">
                Health guides, wellness articles, and product descriptions on Medicsys Pharmacy are
                for general patient education only and are not a substitute for an in-person clinical
                diagnosis, examination, or emergency hospital care. If symptoms worsen or involve
                chest pain, breathing difficulty, sudden severe fever, or allergic swelling, seek
                emergency medical attention immediately.
              </p>
            </article>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <BookOpen size={14} aria-hidden="true" />
                Feedback &amp; Corrections
              </span>
              <h2 className="auth-card__title">Report an Outdated Fact</h2>
              <p className="benefit-card__desc">
                Notice an imprecise product pack detail or health link? Contact our editorial &amp;
                grievance team at <strong>{companyInfo.supportEmail}</strong> or write to Grievance
                Officer <strong>{companyInfo.grievanceOfficer.name}</strong> (
                {companyInfo.grievanceOfficer.email}).
              </p>
              <div className="aeo-sidebar-actions">
                <AppLink to="/health-tips" className="btn btn--primary btn--sm">
                  Explore Health Guides
                </AppLink>
                <AppLink to="/about" className="btn btn--secondary btn--sm">
                  <FileCheck2 size={15} aria-hidden="true" />
                  <span>About Medicsys Pharmacy</span>
                </AppLink>
                <AppLink to="/contact" className="btn btn--secondary btn--sm">
                  Contact Satanpur Desk
                </AppLink>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
