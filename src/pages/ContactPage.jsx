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
import { StoreMapEmbed } from '../components/StoreMapEmbed';
import { TurnstileWidget } from '../components/TurnstileWidget';
import { DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { submitContactEnquiry } from '../services/servicesApi';
import { trackEvent } from '../utils/analytics';

/**
 * Contact, Map & Local Delivery Coverage Page (`/contact`).
 */
export function ContactPage() {
  const { t } = useLanguage();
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
      setErrorMsg(t('contact.errName'));
      return;
    }
    if (!cleanContact) {
      setErrorMsg(t('contact.errContact'));
      return;
    }
    if (cleanMessage.length < 5) {
      setErrorMsg(t('contact.errMsg'));
      return;
    }
    if (!turnstileToken) {
      setErrorMsg(t('contact.errTurnstile'));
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
          t('contact.successMsg', { email: companyInfo.grievanceOfficer.email }),
      });
      setName('');
      setPhoneOrEmail('');
      setMessage('');
      resetChallenge();
      trackEvent('submit_contact_enquiry', { location: 'contact_page' });
    } catch (err) {
      setErrorMsg(
        err?.message || t('contact.errSend', { phone: companyInfo.phone })
      );
      resetChallenge();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[{ label: t('common.home'), to: '/' }, { label: t('contact.breadcrumb') }]}
        />

        <div className="policy-header">
          <span className="eyebrow-badge">
            <MapPin size={15} aria-hidden="true" />
            {t('contact.badge')}
          </span>

          <h1 className="page-title">
            {t('contact.titleLead')}{' '}
            <span className="text-accent">{t('contact.titleAccent')}</span>
          </h1>

          <p className="section-subtitle">
            {t('contact.subtitle', {
              street: companyInfo.streetAddress,
              hours: t('common.openingHours'),
            })}
          </p>
        </div>

        <div className="contact-page-grid">
          <div className="policy-sections">
            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('contact.detailsTitle')}</h2>
              <LocalNapBlock showRegulatory hidePlaceholders />
            </article>

            <article className="card policy-clause-card">
              <h2 className="policy-clause-card__title">{t('contact.enquiryTitle')}</h2>
              <p className="policy-clause-card__body">{t('contact.enquiryDesc')}</p>

              <form className="auth-form" onSubmit={handleSubmit}>
                <div className="field-group">
                  <label htmlFor="contact-name" className="field-label">
                    {t('common.fullName')}
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    className="form-input"
                    placeholder={t('common.enterFullName')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    minLength={2}
                    maxLength={100}
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="contact-reply" className="field-label">
                    {t('contact.replyLabel')}
                  </label>
                  <input
                    id="contact-reply"
                    type="text"
                    className="form-input"
                    placeholder="+91 7254063005 / you@example.com"
                    value={phoneOrEmail}
                    onChange={(e) => setPhoneOrEmail(e.target.value)}
                    maxLength={254}
                    required
                  />
                </div>

                <div className="field-group">
                  <label htmlFor="contact-message" className="field-label">
                    {t('contact.messageLabel')}
                  </label>
                  <textarea
                    id="contact-message"
                    rows="4"
                    className="form-input"
                    placeholder={t('contact.messagePlaceholder')}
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
                  <span>{submitting ? t('contact.sendingBtn') : t('contact.sendBtn')}</span>
                </button>
              </form>
            </article>
          </div>

          <aside className="policy-sidebar">
            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Store size={15} aria-hidden="true" />
                {t('contact.mapBadge')}
              </span>
              <h2 className="footer-col__title">{t('contact.mapTitle')}</h2>
              <p className="benefit-card__desc">{companyInfo.address}</p>

              <StoreMapEmbed variant="contact" />

              <div className="nap-actions">
                <a
                  href={companyInfo.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn--primary btn--sm"
                  onClick={() => trackEvent('get_directions', { location: 'contact_map' })}
                >
                  <ExternalLink size={15} aria-hidden="true" />
                  <span>{t('contact.openMaps')}</span>
                </a>
              </div>
            </div>

            <div className="card policy-governance-card">
              <span className="eyebrow-badge">
                <Truck size={15} aria-hidden="true" />
                {t('contact.covBadge')}
              </span>
              <h2 className="footer-col__title">
                {t('contact.covTitle', {
                  village: DELIVERY_CONFIG.allowedVillage,
                  maxKm: DELIVERY_CONFIG.maxDistanceKm,
                })}
              </h2>
              <p className="benefit-card__desc">
                {t('contact.covDesc', {
                  hours: t('common.openingHours'),
                  village: DELIVERY_CONFIG.allowedVillage,
                  maxKm: DELIVERY_CONFIG.maxDistanceKm,
                  freeKm: DELIVERY_CONFIG.freeDistanceKm,
                  rate: DELIVERY_CONFIG.ratePerKmInr,
                })}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
