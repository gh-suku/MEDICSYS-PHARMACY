import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Send,
  Store,
  Truck,
} from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { LocalNapBlock } from '../components/LocalNapBlock';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { submitContactEnquiry } from '../services/servicesApi';
import { trackEvent } from '../utils/analytics';

/**
 * Contact, Map & Local Delivery Coverage Page (`/contact`).
 * Renders single-source NAP details, interactive Google Maps embed,
 * Satanpur delivery summary, and a live enquiry form delivered to raju@medicsyspharmacy.in.
 */
export function ContactPage() {
  const [name, setName] = useState('');
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [message, setMessage] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);

  const resetChallenge = () => {
    setTurnstileToken('');
    setTurnstileResetSignal((prev) => prev + 1);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessInfo(null);

    const cleanName = name.trim();
    const cleanContact = phoneOrEmail.trim();
    const cleanMessage = message.trim();

    if (cleanName.length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!cleanContact) {
      setErrorMsg('Please enter your mobile number or email address.');
      return;
    }
    if (cleanMessage.length < 5) {
      setErrorMsg('Please enter your enquiry message (at least 5 characters).');
      return;
    }
    if (!turnstileToken) {
      setErrorMsg('Please complete the security verification check before sending your enquiry.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitContactEnquiry({
        name: cleanName,
        phoneOrEmail: cleanContact,
        message: cleanMessage,
        turnstileToken,
      });
      setSuccessInfo({
        referenceNumber: res?.referenceNumber || '',
        message:
          res?.message ||
          `Thank you! Your enquiry has been sent to ${companyInfo.grievanceOfficer.email}.`,
      });
      setName('');
      setPhoneOrEmail('');
      setMessage('');
      resetChallenge();
      trackEvent('submit_contact_enquiry', { location: 'contact_page' });
    } catch (err) {
      setErrorMsg(
        err?.message ||
          `Unable to deliver your enquiry right now. Please call or WhatsApp ${companyInfo.phone}.`
      );
      resetChallenge();
    } finally {
      setSubmitting(false);
    }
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
            Call, WhatsApp, send an enquiry, or visit our store at {companyInfo.streetAddress} (
            {companyInfo.openingHours}).
          </p>
        </div>

        <div className="contact-page-grid">
          <div className="policy-sections">
            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">Store Contact Details &amp; Hours</h2>
              <LocalNapBlock showRegulatory hidePlaceholders />
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">Send an Enquiry</h2>
              <p className="policy-clause-card__body">
                Have a question about medicines, prescriptions, doctor consultations, or lab tests?
                Send us a message and our pharmacy desk will reply shortly.
              </p>

              <form className="auth-form" onSubmit={handleSubmit}>
                <div className="field-group">
                  <label htmlFor="contact-name" className="field-label">
                    Full Name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    className="form-input"
                    placeholder="Enter your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    minLength={2}
                    maxLength={100}
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="contact-reply" className="field-label">
                    Mobile Number or Email
                  </label>
                  <input
                    id="contact-reply"
                    type="text"
                    className="form-input"
                    placeholder="+91 7254063005 or you@example.com"
                    value={phoneOrEmail}
                    onChange={(e) => setPhoneOrEmail(e.target.value)}
                    maxLength={254}
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="contact-message" className="field-label">
                    Enquiry Message
                  </label>
                  <textarea
                    id="contact-message"
                    rows="4"
                    className="form-input"
                    placeholder="Share your question about medicines, doctor slots, or lab tests..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    minLength={5}
                    maxLength={2000}
                    required
                  />
                </div>

                <TurnstileWidget
                  action="contact_enquiry"
                  resetSignal={turnstileResetSignal}
                  onVerify={(tok) => {
                    setTurnstileToken(tok);
                    setErrorMsg('');
                  }}
                  onExpire={() => setTurnstileToken('')}
                  onError={(msg) => {
                    setTurnstileToken('');
                    if (msg) setErrorMsg(msg);
                  }}
                />

                {errorMsg && (
                  <div className="auth-error-box" role="alert">
                    <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {successInfo && (
                  <div className="auth-success-box" role="status">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                      <CheckCircle2 size={17} className="text-primary-brand" aria-hidden="true" />
                      <span>{successInfo.message}</span>
                    </span>
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn--accent"
                  style={{ width: 'fit-content' }}
                  disabled={submitting}
                >
                  <Send size={15} aria-hidden="true" />
                  <span>{submitting ? 'Sending Enquiry...' : 'Send Enquiry'}</span>
                </button>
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
              <p className="benefit-card__desc">{companyInfo.address}</p>

              <div className="contact-map-frame">
                <iframe
                  title="Medicsys Pharmacy Satanpur Google Maps Location"
                  src={companyInfo.googleMapsEmbedUrl}
                  width="600"
                  height="340"
                  loading="lazy"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>

              <div className="nap-actions">
                <a
                  href={companyInfo.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--primary btn--sm"
                  onClick={() => trackEvent('get_directions', { location: 'contact_map' })}
                >
                  <ExternalLink size={15} aria-hidden="true" />
                  <span>Open in Google Maps</span>
                </a>
              </div>
            </div>

            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Truck size={15} aria-hidden="true" />
                Pickup &amp; Local Delivery
              </span>
              <h2 className="footer-col__title">
                {DELIVERY_CONFIG.allowedVillage} Coverage (Within {DELIVERY_CONFIG.maxDistanceKm} km)
              </h2>
              <p className="benefit-card__desc">
                Counter pickup is always <strong>FREE</strong> during store hours (
                <strong>{companyInfo.openingHours}</strong>). Doorstep medicine delivery and home
                lab sample pickup cover {DELIVERY_CONFIG.allowedVillage} up to{' '}
                <strong>{DELIVERY_CONFIG.maxDistanceKm} km</strong> — first{' '}
                <strong>{DELIVERY_CONFIG.freeDistanceKm} km FREE</strong>, then{' '}
                <strong>₹{DELIVERY_CONFIG.ratePerKmInr}/km</strong>.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
