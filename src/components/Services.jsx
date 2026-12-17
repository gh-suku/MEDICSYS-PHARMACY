import React from 'react';
import { Activity, ArrowUpRight, FlaskConical, QrCode, ShieldCheck, Stethoscope, Syringe, Truck } from 'lucide-react';
import { assets } from '../assets/images';
import { pharmacyServices } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { IconGlyph } from './IconGlyph';

/**
 * Section 3 — Pharmacy Services, Doctor Consultancy & Lab Tests
 * Features responsive quick booking entry points (with role-gated Delivery QR Desk),
 * link to dedicated Satanpur Delivery & Ordering Summary, and service guideline pages.
 */
export function Services({ canScanQr = false }) {
  return (
    <section id="services" className="section section--soft">
      <div className="container">
        <div className="services-top-row">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <span className="eyebrow-badge">Our Services</span>
            <h2 className="section-title">
              More Than <span className="text-accent">Just a Pharmacy</span>
            </h2>
            <p className="section-subtitle">
              Your Complete Healthcare Partner &mdash; home delivery of medicines in Satanpur,
              doctor consultation in Samastipur, lab tests, physiotherapy, and vaccination care.
            </p>
          </div>

          <div className="services-cta-group">
            <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
              <Stethoscope size={16} aria-hidden="true" />
              <span>Book Doctor Consultancy</span>
            </AppLink>
            <AppLink to="/lab-tests" className="btn btn--accent btn--sm">
              <FlaskConical size={16} aria-hidden="true" />
              <span>Book Lab Tests</span>
            </AppLink>
            <AppLink to="/physiotherapy" className="btn btn--secondary btn--sm">
              <Activity size={16} aria-hidden="true" />
              <span>Book Physiotherapy</span>
            </AppLink>
            <AppLink to="/vaccination" className="btn btn--secondary btn--sm">
              <Syringe size={16} aria-hidden="true" />
              <span>Book Vaccination</span>
            </AppLink>
            <AppLink to="/satanpur-delivery" className="btn btn--secondary btn--sm">
              <Truck size={16} aria-hidden="true" />
              <span>Delivery &amp; Ordering Guide</span>
            </AppLink>
            {canScanQr && (
              <AppLink to="/scan-qr" className="btn btn--secondary btn--sm">
                <QrCode size={16} aria-hidden="true" />
                <span>Delivery QR Desk</span>
              </AppLink>
            )}
          </div>
        </div>

        <div className="services-layout">
          <div className="services-grid">
            {pharmacyServices.map((service) => (
              <article key={service.id} className="card service-card">
                <div className="card-top-row">
                  <div className="icon-circle">
                    <IconGlyph name={service.icon} size={22} />
                  </div>
                  <span className="card-pill-tag">{service.tag}</span>
                </div>
                <h3 className="service-card__title">{service.title}</h3>
                <p className="service-card__desc">{service.description}</p>
                <AppLink to={service.href || '/products'} className="service-card__link">
                  <span>{service.ctaLabel || 'Explore service'}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </AppLink>
              </article>
            ))}
          </div>

          <div className="services-family-panel">
            <div className="services-family-panel__frame">
              <picture>
                <source srcSet="/images/family-health.avif" type="image/avif" />
                <source srcSet="/images/family-health.webp" type="image/webp" />
                <img
                  src={assets.family}
                  width={543}
                  height={324}
                  alt="Happy Indian family smiling together representing family health and wellness"
                  className="services-family-panel__img"
                  loading="lazy"
                  decoding="async"
                />
              </picture>
            </div>
            <div className="trust-pill-badge">
              <ShieldCheck size={18} className="text-primary-brand" aria-hidden="true" />
              <span>Trusted by Families Across Satanpur &amp; Samastipur.</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
