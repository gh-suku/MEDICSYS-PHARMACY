import React from 'react';
import { ArrowUpRight, FlaskConical, QrCode, ShieldCheck, Stethoscope } from 'lucide-react';
import { assets } from '../assets/images';
import { pharmacyServices } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { AeoKeyFacts } from './AeoKeyFacts';
import { IconGlyph } from './IconGlyph';

/**
 * Section 3 — Pharmacy Services, Doctor Consultancy & Lab Tests
 * Features responsive quick booking entry points (with role-gated Delivery QR Desk),
 * interactive Prescription upload entry, and dedicated service guideline pages.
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
              doctor consultation in Samastipur, and lab test home collection within 5 km.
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

        <AeoKeyFacts
          id="satanpur-delivery-summary"
          eyebrow="Satanpur Delivery & Ordering Summary"
          question="Does Medicsys Pharmacy deliver medicines in Satanpur, Samastipur?"
          directAnswer="Yes. Medicsys Pharmacy offers home delivery of medicines and healthcare essentials strictly within Satanpur (up to 5 km from our Satanpur - Salempur Rd store) at ₹20 per km. Walk-in Store Pickup at our Ward 01 counter is always free (₹0) everyday between 8:00 AM and 10:00 PM."
          facts={[
            { label: 'Home Delivery Area', value: 'Satanpur village strictly within 5 km radius' },
            { label: 'Delivery Fee', value: '₹20 per km (Store Counter Pickup is ₹0 Free)' },
            { label: 'Counter Timings', value: 'Everyday 8:00 AM to 10:00 PM (Support 24 x 7)' },
            { label: 'Payment Methods', value: 'Razorpay Online (UPI/Cards) & Offline Cash/UPI' },
          ]}
          stepsHeading="How to Order Medicines Online from Medicsys Pharmacy"
          steps={[
            {
              title: 'Select Products or Upload Rx',
              detail: 'Add OTC wellness items from Products or upload your doctor prescription photo.',
            },
            {
              title: 'Choose Pickup or Delivery',
              detail: 'Pick Free Store Pickup (₹0) or enter your Satanpur delivery address within 5 km.',
            },
            {
              title: 'Pay Online or at Counter',
              detail: 'Complete Razorpay UPI/card payment or pay cash/UPI upon pickup or delivery.',
            },
            {
              title: 'Verify Handover with QR',
              detail: 'Present your invoice verification QR code for fast batch-checked handover.',
            },
          ]}
        />
      </div>
    </section>
  );
}
