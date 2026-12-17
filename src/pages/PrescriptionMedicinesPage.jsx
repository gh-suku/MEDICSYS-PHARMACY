import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  FileImage,
  Home,
  Pill,
  ShieldCheck,
  Stethoscope,
  Store,
  Upload,
} from 'lucide-react';
import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { AeoKeyFacts } from '../components/AeoKeyFacts';
import { submitPrescriptionRequest } from '../services/servicesApi';
import { compressImageForUpload, formatByteSize } from '../utils/imageCompression';
import { trackEvent } from '../utils/analytics';

const DISTANCE_PRESETS = [2, 5, 8, 10, 12, 15];

/**
 * Prescription Medicines Upload & Fulfillment Page (`/prescription-medicines`).
 */
export function PrescriptionMedicinesPage({ currentUser }) {
  const { t } = useLanguage();
  const [patientName, setPatientName] = useState(currentUser?.fullName || '');
  const [patientPhone, setPatientPhone] = useState(currentUser?.phone || '');
  const [patientEmail, setPatientEmail] = useState(currentUser?.email || '');

  const [fulfillmentType, setFulfillmentType] = useState('pickup');
  const [villageName, setVillageName] = useState(DELIVERY_CONFIG.allowedVillage);
  const [addressLine, setAddressLine] = useState(currentUser?.addressLine || '');
  const [distanceInput, setDistanceInput] = useState('2');
  const [notes, setNotes] = useState('');

  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [imageMeta, setImageMeta] = useState(null);
  const [compressing, setCompressing] = useState(false);
  const [fileInputKey, setFileInputKey] = useState(0);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRx, setSubmittedRx] = useState(null);
  const uploadSeqRef = useRef(0);

  useEffect(() => {
    if (currentUser) {
      setPatientName((prev) => prev || currentUser.fullName || '');
      setPatientPhone((prev) => prev || currentUser.phone || '');
      setPatientEmail((prev) => prev || currentUser.email || '');
      setAddressLine((prev) => prev || currentUser.addressLine || '');
    }
  }, [currentUser]);

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  const isDelivery = fulfillmentType === 'delivery';

  const handleFileChange = async (e) => {
    const rawFile = e.target.files?.[0] || null;
    const seq = ++uploadSeqRef.current;
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(null);
    setImagePreview('');
    setImageMeta(null);
    if (!rawFile) return;

    setErrorMsg('');
    setCompressing(true);
    try {
      const result = await compressImageForUpload(rawFile, { preset: 'prescription' });
      if (uploadSeqRef.current !== seq) return;
      setImageFile(result.file);
      setImageMeta(result);
      setImagePreview(URL.createObjectURL(result.file));
    } catch (err) {
      if (uploadSeqRef.current !== seq) return;
      e.target.value = '';
      setErrorMsg(err?.message || t('rx.errSubmit'));
    } finally {
      if (uploadSeqRef.current === seq) {
        setCompressing(false);
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!imageFile) {
      setErrorMsg(t('rx.errNoFile'));
      return;
    }

    const formData = new FormData();
    formData.append('patientName', patientName);
    formData.append('patientPhone', patientPhone);
    formData.append('patientEmail', patientEmail);
    formData.append('fulfillmentType', fulfillmentType);
    formData.append('villageName', isDelivery ? villageName : DELIVERY_CONFIG.allowedVillage);
    formData.append('addressLine', isDelivery ? addressLine : '');
    formData.append('distanceKm', isDelivery ? String(distanceInput || 1) : '0');
    formData.append('notes', notes);
    formData.append('prescriptionImage', imageFile);

    setSubmitting(true);
    try {
      const res = await submitPrescriptionRequest(formData);
      setSubmittedRx(res.prescription);
      trackEvent('upload_prescription', {
        fulfillment_type: fulfillmentType,
      });
      setNotes('');
      setImageFile(null);
      setImageMeta(null);
      setFileInputKey((k) => k + 1);
      if (imagePreview) URL.revokeObjectURL(imagePreview);
      setImagePreview('');
    } catch (err) {
      setErrorMsg(err.message || t('rx.errSubmit'));
    } finally {
      setSubmitting(false);
    }
  };

  if (submittedRx) {
    return (
      <section className="section page-hero-surface checkout-page-section">
        <div className="container">
          <div className="card checkout-confirmation-card">
            <span className="eyebrow-badge">
              <CheckCircle2 size={15} aria-hidden="true" />
              {t('rx.confirmedBadge')}
            </span>
            <h1 className="page-title">
              {t('checkout.thankYou')} <span className="text-accent">{submittedRx.patientName}</span>
            </h1>
            <p className="section-subtitle">
              {t('rx.confirmedMsg', { ref: submittedRx.referenceNumber })}
            </p>

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('rx.refNumber')}</span>
                <strong>{submittedRx.referenceNumber}</strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('rx.status')}</span>
                <span className="card-pill-tag">{submittedRx.status}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('checkout.fulfillment')}</span>
                <strong>
                  {submittedRx.fulfillmentType === 'delivery'
                    ? t('checkout.confirmedMsgDelivery', { km: submittedRx.distanceKm })
                    : `${t('common.storePickup')} (₹0)`}
                </strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('rx.contactPhone')}</span>
                <span>{submittedRx.patientPhone}</span>
              </div>
              {submittedRx.addressLine && (
                <div className="auth-row-between">
                  <span className="benefit-card__desc">{t('rx.address')}</span>
                  <span>{submittedRx.addressLine}</span>
                </div>
              )}
            </div>

            <div className="demo-notice">
              {t('rx.confirmedNote', { phone: submittedRx.patientPhone })}
            </div>

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setSubmittedRx(null)}
              >
                {t('rx.uploadAnother')}
              </button>
              {currentUser ? (
                <AppLink to="/account" className="btn btn--secondary">
                  {t('rx.viewMine')}
                </AppLink>
              ) : (
                <AppLink to="/" className="btn btn--secondary">
                  {t('common.backToHomepage')}
                </AppLink>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const rxGuidelines = [
    { title: t('rx.g1T'), desc: t('rx.g1D') },
    { title: t('rx.g2T'), desc: t('rx.g2D') },
    { title: t('rx.g3T'), desc: t('rx.g3D') },
    { title: t('rx.g4T'), desc: t('rx.g4D') },
  ];

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[{ label: t('common.home'), to: '/' }, { label: t('rx.breadcrumb') }]}
        />
        <div className="section-header">
          <AppLink to="/#services" className="btn btn--secondary btn--sm" style={{ width: 'fit-content' }}>
            <ArrowLeft size={15} aria-hidden="true" />
            {t('common.backToServices')}
          </AppLink>
          <span className="eyebrow-badge">
            <Pill size={15} aria-hidden="true" />
            {t('rx.badge')}
          </span>
          <h1 className="page-title">
            {t('rx.titleLead')} <span className="text-accent">{t('rx.titleAccent')}</span>
          </h1>
          <p className="section-subtitle">{t('rx.subtitle')}</p>
        </div>

        <AeoKeyFacts
          id="rx-upload-facts"
          eyebrow={t('rx.aeoEyebrow')}
          question={t('rx.aeoQ')}
          directAnswer={t('rx.aeoA')}
          facts={[
            { label: t('rx.aeoFact1L'), value: t('rx.aeoFact1V') },
            {
              label: t('rx.aeoFact2L'),
              value: t('rx.aeoFact2V', {
                pharmacist: companyInfo.regulatory.pharmacistNameAndReg,
                address: companyInfo.streetAddress,
              }),
            },
            { label: t('rx.aeoFact3L'), value: t('rx.aeoFact3V') },
            { label: t('rx.aeoFact4L'), value: t('rx.aeoFact4V') },
          ]}
          stepsHeading={t('rx.aeoStepsHeading')}
          steps={[
            { title: t('rx.aeoS1T'), detail: t('rx.aeoS1D') },
            { title: t('rx.aeoS2T'), detail: t('rx.aeoS2D') },
            { title: t('rx.aeoS3T'), detail: t('rx.aeoS3D') },
            { title: t('rx.aeoS4T'), detail: t('rx.aeoS4D') },
          ]}
        />

        <div className="checkout-layout">
          <div className="checkout-main-col">
            {errorMsg && (
              <div className="auth-error-box" role="alert">
                <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <form className="card checkout-step-card" onSubmit={handleSubmit}>
              <div className="checkout-step-head">
                <span className="checkout-step-num">1</span>
                <div>
                  <h2 className="auth-card__title">{t('rx.step1Title')}</h2>
                  <p className="benefit-card__desc">{t('rx.step1Desc')}</p>
                </div>
              </div>

              <div className="auth-two-col">
                <label className="field-group">
                  <span className="field-label">{t('rx.patientCustomerName')}</span>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={t('common.enterFullName')}
                    minLength={2}
                    maxLength={100}
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    required
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">{t('common.mobileNumber')}</span>
                  <input
                    type="tel"
                    className="form-input"
                    placeholder="+91 98XXXXXXXX"
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    required
                  />
                </label>
              </div>

              <label className="field-group">
                <span className="field-label">{t('rx.emailOptional')}</span>
                <input
                  type="email"
                  className="form-input"
                  placeholder="you@example.com"
                  value={patientEmail}
                  onChange={(e) => setPatientEmail(e.target.value)}
                />
              </label>

              <div className="checkout-step-head">
                <span className="checkout-step-num">2</span>
                <div>
                  <h2 className="auth-card__title">{t('rx.step2Title')}</h2>
                  <p className="benefit-card__desc">{t('rx.step2Desc')}</p>
                </div>
              </div>

              <label className="field-group">
                <span className="field-label">{t('rx.photoLabel')}</span>
                <div className="admin-upload-box">
                  <FileImage size={20} className="text-primary-brand" aria-hidden="true" />
                  <input
                    key={fileInputKey}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="form-input"
                    onChange={handleFileChange}
                    required
                  />
                </div>
              </label>

              {compressing && <div className="demo-notice">{t('rx.compressing')}</div>}

              {imagePreview && (
                <div className="admin-upload-preview">
                  <img src={imagePreview} alt={t('rx.photoLabel')} />
                  <div>
                    <div className="tip-row-card__title">{imageFile?.name}</div>
                    <div className="benefit-card__desc">
                      {imageMeta?.compressed
                        ? `${formatByteSize(imageMeta.originalBytes)} → ${formatByteSize(
                            imageMeta.compressedBytes
                          )} (-${imageMeta.savedPercent}%)`
                        : formatByteSize(imageFile?.size)}
                      {imageMeta?.width && imageMeta?.height
                        ? ` • ${imageMeta.width}×${imageMeta.height}px`
                        : ''}
                    </div>
                  </div>
                </div>
              )}

              <div className="checkout-step-head">
                <span className="checkout-step-num">3</span>
                <div>
                  <h2 className="auth-card__title">{t('rx.step3Title')}</h2>
                  <p className="benefit-card__desc">
                    {t('rx.step3Desc', { maxKm: DELIVERY_CONFIG.maxDistanceKm })}
                  </p>
                </div>
              </div>

              <div className="checkout-option-grid">
                <button
                  type="button"
                  className={`checkout-option-card ${
                    fulfillmentType === 'pickup' ? 'checkout-option-card--active' : ''
                  }`}
                  onClick={() => setFulfillmentType('pickup')}
                >
                  <div className="checkout-option-card__top">
                    <span className="icon-circle">
                      <Store size={18} aria-hidden="true" />
                    </span>
                    <span className="card-pill-tag">{t('common.free')}</span>
                  </div>
                  <div className="tip-row-card__title">{t('checkout.pickupTitle')}</div>
                  <p className="benefit-card__desc">{DELIVERY_CONFIG.storeAddress}</p>
                </button>

                <button
                  type="button"
                  className={`checkout-option-card ${
                    fulfillmentType === 'delivery' ? 'checkout-option-card--active' : ''
                  }`}
                  onClick={() => setFulfillmentType('delivery')}
                >
                  <div className="checkout-option-card__top">
                    <span className="icon-circle">
                      <Home size={18} aria-hidden="true" />
                    </span>
                    <span className="card-pill-tag">{t('checkout.freeFirst5')}</span>
                  </div>
                  <div className="tip-row-card__title">{t('checkout.deliveryTitle')}</div>
                  <p className="benefit-card__desc">
                    {t('checkout.deliveryDesc', {
                      village: DELIVERY_CONFIG.allowedVillage,
                      maxKm: DELIVERY_CONFIG.maxDistanceKm,
                      rate: DELIVERY_CONFIG.ratePerKmInr,
                    })}
                  </p>
                </button>
              </div>

              {isDelivery && (
                <div className="checkout-delivery-box">
                  <div className="checkout-distance-pills">
                    {DISTANCE_PRESETS.map((km) => {
                      const fee = calculateDeliveryFeeInr(km);
                      return (
                        <button
                          key={km}
                          type="button"
                          className={`policy-pill-link ${
                            Number(distanceInput) === km ? 'policy-pill-link--active' : ''
                          }`}
                          onClick={() => setDistanceInput(String(km))}
                        >
                          {km} km ({fee === 0 ? t('common.free') : `₹${fee}`})
                        </button>
                      );
                    })}
                  </div>
                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">{t('common.villageLabel')}</span>
                      <input
                        type="text"
                        className="form-input"
                        value={villageName}
                        onChange={(e) => setVillageName(e.target.value)}
                        required
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">{t('common.distanceKmLabel')}</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        max={DELIVERY_CONFIG.maxDistanceKm}
                        className="form-input"
                        value={distanceInput}
                        onChange={(e) => setDistanceInput(e.target.value)}
                        required
                      />
                    </label>
                  </div>
                  <label className="field-group">
                    <span className="field-label">{t('common.addressSatanpurLabel')}</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder={t('common.addressShortPlaceholder')}
                      minLength={5}
                      value={addressLine}
                      onChange={(e) => setAddressLine(e.target.value)}
                      required
                    />
                  </label>
                </div>
              )}

              <label className="field-group">
                <span className="field-label">{t('rx.notesLabel')}</span>
                <textarea
                  rows={3}
                  className="form-input"
                  placeholder={t('rx.notesPlaceholder')}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>

              <button
                type="submit"
                className="btn btn--accent"
                disabled={submitting || compressing}
              >
                <Upload size={17} aria-hidden="true" />
                <span>
                  {compressing
                    ? t('rx.optimizingBtn')
                    : submitting
                      ? t('rx.submittingBtn')
                      : t('rx.submitBtn')}
                </span>
              </button>
            </form>
          </div>

          <aside className="card account-sidebar">
            <span className="eyebrow-badge">
              <ClipboardCheck size={14} aria-hidden="true" />
              {t('rx.guideBadge')}
            </span>
            <h2 className="auth-card__title">{t('rx.guideTitle')}</h2>
            <div className="tips-list">
              {rxGuidelines.map((item) => (
                <div key={item.title} className="cart-item-row">
                  <div>
                    <div className="tip-row-card__title">{item.title}</div>
                    <div className="tip-row-card__desc">{item.desc}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="demo-notice">{t('rx.needRxNotice')}</div>
            <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
              <Stethoscope size={15} aria-hidden="true" />
              <span>{t('common.bookDoctor')}</span>
            </AppLink>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldCheck size={15} className="text-primary-brand" aria-hidden="true" />
              <span className="benefit-card__desc">{t('rx.personnelNote')}</span>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
