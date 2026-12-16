import React from 'react';
import { Award, CheckCircle2, FileCheck2, MapPin, ShieldCheck, Store, Truck } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LocalNapBlock } from '../components/LocalNapBlock';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';

/**
 * About Medicsys Pharmacy Page (`/about`).
 * E-E-A-T credentials, licence/pharmacist placeholders, medicine sourcing policy,
 * and local community healthcare overview in Satanpur, Samastipur, Bihar.
 */
export function AboutPage() {
  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'About Medicsys Pharmacy' }]} />

        <div className="policy-header">
          <span className="eyebrow-badge">
            <ShieldCheck size={15} aria-hidden="true" />
            Community Pharmacy &bull; E-E-A-T Care Standards
          </span>

          <h1 className="page-title">
            About <span className="text-accent">Medicsys Pharmacy</span> &mdash; Satanpur, Samastipur
          </h1>

          <p className="section-subtitle">
            Your neighborhood pharmacy in Satanpur and trusted medical store in Samastipur, Bihar
            &mdash; delivering verified medicines, pharmacist guidance, doctor consultations, and
            diagnostic lab tests daily from 8:00 AM to 10:00 PM.
          </p>
        </div>

        <div className="policy-grid">
          <div className="policy-sections">
            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">
                Community Healthcare Rooted in Satanpur, Samastipur
              </h2>
              <p className="policy-clause-card__body">
                Located at <strong>{companyInfo.address}</strong>, {companyInfo.brandName} serves
                families across Satanpur and nearby Samastipur neighbourhoods with authentic
                medicines, OTC healthcare essentials, nutrition supplements, and mother-baby care.
                Patients can pick up orders free of charge at our pharmacy counter or schedule home
                delivery of medicines in Satanpur within {DELIVERY_CONFIG.maxDistanceKm} km (first{' '}
                {DELIVERY_CONFIG.freeDistanceKm} km free, then ₹{DELIVERY_CONFIG.ratePerKmInr}/km).
              </p>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">
                Quality, Cold-Chain &amp; Ethical Medicine Sourcing Policy
              </h2>
              <p className="policy-clause-card__body">
                Every medicine and wellness product at Medicsys Pharmacy is procured strictly
                through authorized pharmaceutical distributors and manufacturers. Before dispensing,
                our counter team checks batch numbers, expiry dates, intact tamper-evident seals,
                and storage temperature requirements so patients receive safe, uncompromised care.
              </p>
              <ul className="checklist-grid" style={{ marginTop: 'var(--space-sm)' }}>
                <li className="checklist-item">
                  <CheckCircle2 size={16} className="text-primary-brand" aria-hidden="true" />
                  <span>100% distributor-verified inventory with expiry verification prior to dispatch</span>
                </li>
                <li className="checklist-item">
                  <CheckCircle2 size={16} className="text-primary-brand" aria-hidden="true" />
                  <span>Schedule H / H1 / X prescription medicines dispensed only after prescription review</span>
                </li>
                <li className="checklist-item">
                  <CheckCircle2 size={16} className="text-primary-brand" aria-hidden="true" />
                  <span>Transparent billing with GST-compliant receipts and QR pass handover confirmation</span>
                </li>
              </ul>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">
                Licensing, Pharmacist Supervision &amp; Regulatory Details
              </h2>
              <p className="policy-clause-card__body">
                Medicsys Pharmacy operates under licensed retail pharmacy oversight and customer
                grievance redressal led by Grievance Officer{' '}
                <strong>{companyInfo.grievanceOfficer.name}</strong>. Official statutory registration
                identifiers are maintained below for patient verification:
              </p>
              <div className="cart-summary-box" style={{ marginTop: 'var(--space-sm)' }}>
                {/* TODO(owner): Replace regulatory placeholders below with verified licence numbers */}
                <div className="auth-row-between">
                  <span className="benefit-card__desc">Registered Pharmacist</span>
                  <strong>{companyInfo.regulatory.pharmacistNameAndReg}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">Retail Drug Licence No.</span>
                  <strong>{companyInfo.regulatory.drugLicenceNumber}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">GSTIN</span>
                  <strong>{companyInfo.regulatory.gstin}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">Google Business Profile</span>
                  <strong>{companyInfo.regulatory.googleBusinessProfileUrl}</strong>
                </div>
                <div className="auth-row-between">
                  <span className="benefit-card__desc">Years Serving Community</span>
                  <strong>Active Community Pharmacy in Ward Number 01, Chok NH28, Satanpur</strong>
                </div>
              </div>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">
                Doctor Consultations &amp; Diagnostic Lab Support
              </h2>
              <p className="policy-clause-card__body">
                Beyond medicine dispensing, families can book in-clinic or online doctor
                consultations in Samastipur and schedule diagnostic lab tests with walk-in visits or
                lab test home collection in Satanpur within {DELIVERY_CONFIG.maxDistanceKm} km (first{' '}
                {DELIVERY_CONFIG.freeDistanceKm} km free, then ₹{DELIVERY_CONFIG.ratePerKmInr}/km). Each appointment uses a
                single-patient slot lock and a verifiable QR confirmation pass.
              </p>
              <div className="hero-cta-group" style={{ marginTop: 'var(--space-sm)' }}>
                <AppLink to="/products" className="btn btn--primary btn--sm">
                  Browse Medicines
                </AppLink>
                <AppLink to="/doctor-consultancy" className="btn btn--secondary btn--sm">
                  Book Doctor Consultation
                </AppLink>
                <AppLink to="/lab-tests" className="btn btn--secondary btn--sm">
                  Book Lab Tests
                </AppLink>
                <AppLink to="/prescription-medicines" className="btn btn--secondary btn--sm">
                  Upload Prescription (Rx)
                </AppLink>
              </div>
            </article>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Store size={15} aria-hidden="true" />
                Verified Store NAP
              </span>
              <h2 className="footer-col__title">Visit or Contact Our Pharmacy</h2>
              <LocalNapBlock showRegulatory />
              <div className="hero-cta-group" style={{ marginTop: 'var(--space-md)' }}>
                <AppLink to="/contact" className="btn btn--accent btn--sm">
                  <MapPin size={15} aria-hidden="true" />
                  <span>View Map &amp; Directions</span>
                </AppLink>
              </div>
            </div>

            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Truck size={15} aria-hidden="true" />
                Local Delivery Policy
              </span>
              <h2 className="footer-col__title">Satanpur Service Area</h2>
              <p className="benefit-card__desc">
                Free counter pickup at {companyInfo.streetAddress}. Doorstep delivery &amp; home lab
                sample collection are available strictly within {DELIVERY_CONFIG.maxDistanceKm} km
                of Satanpur (first {DELIVERY_CONFIG.freeDistanceKm} km free, then ₹{DELIVERY_CONFIG.ratePerKmInr}/km).
              </p>
              <div className="hero-cta-group" style={{ marginTop: 'var(--space-sm)' }}>
                <AppLink to="/shipping-policy" className="policy-pill-link">
                  <FileCheck2 size={14} aria-hidden="true" />
                  <span>Shipping Policy</span>
                </AppLink>
                <AppLink to="/refund-policy" className="policy-pill-link">
                  <Award size={14} aria-hidden="true" />
                  <span>Refund Policy</span>
                </AppLink>
                <AppLink to="/editorial-policy" className="policy-pill-link">
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>Editorial Policy</span>
                </AppLink>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
