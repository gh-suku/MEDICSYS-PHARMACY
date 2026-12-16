import React, { useState } from 'react';
import { Clock, ExternalLink, Mail, MapPin, MessageCircle, Phone, Send, Store, Truck } from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LocalNapBlock } from '../components/LocalNapBlock';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';

/**
 * Contact, Map & Local Delivery Coverage Page (`/contact`).
 * Renders single-source NAP details, interactive Google Maps embed, store hours,
 * Satanpur 15 km delivery explanation, and an accessible support inquiry form.
 */
export function ContactPage() {
  const [name, setName] = useState('');
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSubmitted(true);
    setName('');
    setPhoneOrEmail('');
    setMessage('');
  };

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Contact & Store Location' }]} />

        <div className="policy-header">
          <span className="eyebrow-badge">
            <MapPin size={15} aria-hidden="true" />
            Visit Us in Satanpur, Samastipur
          </span>

          <h1 className="page-title">
            Contact <span className="text-accent">Medicsys Pharmacy</span>
          </h1>

          <p className="section-subtitle">
            Call, WhatsApp, or visit our medical store in Samastipur at {companyInfo.streetAddress} for
            medicines, prescription guidance, doctor consultations, and lab sample collection.
          </p>
        </div>

        <div className="contact-page-grid">
          <div className="policy-sections">
            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">Store Address, Phone &amp; Opening Hours</h2>
              <LocalNapBlock showRegulatory />
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">
                Home Delivery Area in Satanpur (Within {DELIVERY_CONFIG.maxDistanceKm} km)
              </h2>
              <p className="policy-clause-card__body">
                You can pick up any medicine or wellness order free of charge at our counter during
                store hours (<strong>{companyInfo.openingHours}</strong>). For patients needing home
                delivery of medicines in Satanpur or lab test home collection in Satanpur, delivery
                covers addresses within <strong>{DELIVERY_CONFIG.maxDistanceKm} km</strong> of our
                store (first <strong>{DELIVERY_CONFIG.freeDistanceKm} km FREE</strong>, then{' '}
                <strong>₹{DELIVERY_CONFIG.ratePerKmInr} per km</strong>).
              </p>
              <div className="hero-cta-group" style={{ marginTop: 'var(--space-sm)' }}>
                <AppLink to="/prescription-medicines" className="btn btn--primary btn--sm">
                  Upload Prescription (Rx)
                </AppLink>
                <AppLink to="/shipping-policy" className="btn btn--secondary btn--sm">
                  View Shipping &amp; Delivery Rules
                </AppLink>
                <AppLink to="/about" className="btn btn--secondary btn--sm">
                  About Our Pharmacy
                </AppLink>
              </div>
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">Send a Message to Our Support Desk</h2>
              <form className="tips-list" onSubmit={handleSubmit}>
                <div>
                  <label htmlFor="contact-name" className="benefit-card__desc" style={{ display: 'block', marginBottom: '4px' }}>
                    Full Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    className="form-input"
                    placeholder="Enter your name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="contact-reply" className="benefit-card__desc" style={{ display: 'block', marginBottom: '4px' }}>
                    Phone Number or Email
                  </label>
                  <input
                    id="contact-reply"
                    type="text"
                    className="form-input"
                    placeholder="+91 7254063005 or email"
                    value={phoneOrEmail}
                    onChange={(e) => setPhoneOrEmail(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="contact-message" className="benefit-card__desc" style={{ display: 'block', marginBottom: '4px' }}>
                    Message or Medicine Inquiry
                  </label>
                  <textarea
                    id="contact-message"
                    rows="3"
                    className="form-input"
                    placeholder="Share your question about medicines, doctor slots, or lab tests..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    required
                  />
                </div>
                <button type="submit" className="btn btn--accent" style={{ width: 'fit-content' }}>
                  <Send size={15} aria-hidden="true" />
                  <span>Send Inquiry</span>
                </button>
                {submitted && (
                  <p className="tip-row-card__action" role="status">
                    Thank you. For urgent orders or immediate pharmacist assistance, call or WhatsApp{' '}
                    {companyInfo.phone}.
                  </p>
                )}
              </form>
            </article>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Store size={15} aria-hidden="true" />
                Location Map &amp; Directions
              </span>
              <h2 className="footer-col__title">Find Medicsys Pharmacy on Google Maps</h2>
              <p className="benefit-card__desc">
                {companyInfo.address} &bull; Coordinates: {companyInfo.coordinates.latitude.toFixed(5)},{' '}
                {companyInfo.coordinates.longitude.toFixed(5)}
              </p>

              <div className="contact-map-frame">
                <iframe
                  title="Medicsys Pharmacy Satanpur Google Maps Location"
                  src={companyInfo.googleMapsEmbedUrl}
                  width="600"
                  height="380"
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>

              <div className="nap-actions" style={{ marginTop: 'var(--space-sm)' }}>
                <a
                  href={companyInfo.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--primary btn--sm"
                >
                  <ExternalLink size={15} aria-hidden="true" />
                  <span>Open in Google Maps</span>
                </a>
                <a href={companyInfo.telHref} className="btn btn--secondary btn--sm">
                  <Phone size={15} aria-hidden="true" />
                  <span>Call Store</span>
                </a>
                <a
                  href={companyInfo.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--secondary btn--sm"
                >
                  <MessageCircle size={15} aria-hidden="true" />
                  <span>WhatsApp</span>
                </a>
              </div>
            </div>

            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Clock size={15} aria-hidden="true" />
                Store Hours &amp; Delivery Summary
              </span>
              <h2 className="footer-col__title">Quick Store Facts</h2>
              <ul className="footer-meta-list">
                <li className="footer-meta-item">
                  <Clock size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>Open {companyInfo.openingHours}</span>
                </li>
                <li className="footer-meta-item">
                  <Truck size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>
                    {DELIVERY_CONFIG.allowedVillage} delivery: up to {DELIVERY_CONFIG.maxDistanceKm} km (First{' '}
                    {DELIVERY_CONFIG.freeDistanceKm} km FREE, then ₹{DELIVERY_CONFIG.ratePerKmInr}/km)
                  </span>
                </li>
                <li className="footer-meta-item">
                  <Mail size={15} className="text-primary-brand" aria-hidden="true" />
                  <span>Support: {companyInfo.supportEmail}</span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
