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
import { AppLink } from '../router/RouterContext';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { AeoKeyFacts } from '../components/AeoKeyFacts';
import { submitPrescriptionRequest } from '../services/servicesApi';
import { compressImageForUpload, formatByteSize } from '../utils/imageCompression';
import { trackEvent } from '../utils/analytics';

const DISTANCE_PRESETS = [2, 5, 8, 10, 12, 15];

const RX_GUIDELINES = [
  {
    title: 'Doctor Name, Date & Signature',
    desc: 'Ensure the prescriber name, clinic details, registration number, and date are clearly visible.',
  },
  {
    title: 'Clear, Well-Lit Full Photo',
    desc: 'Capture the complete prescription flat without glare, shadows, or cropped margins.',
  },
  {
    title: 'Patient Name & Dosage Lines',
    desc: 'Keep patient details, medicine strength, and duration readable for our licensed pharmacist.',
  },
  {
    title: 'Pharmacist Verification Before Dispatch',
    desc: 'Our pharmacy desk reviews your Rx, confirms stock & pricing, and coordinates pickup or Satanpur delivery.',
  },
];

/**
 * Prescription Medicines Upload & Fulfillment Page (`/prescription-medicines`).
 * Lets users attach/compress a prescription photo, choose Pickup or Satanpur Delivery,
 * and submit directly to the Pharmacy Admin Review Desk.
 */
export function PrescriptionMedicinesPage({ currentUser }) {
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
      setErrorMsg(err?.message || 'Unable to process the selected prescription image.');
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
      setErrorMsg('Please attach a clear image of your medical prescription.');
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
      setErrorMsg(err.message || 'Unable to submit your prescription right now.');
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
              Prescription Received
            </span>
            <h1 className="page-title">
              Thank You, <span className="text-accent">{submittedRx.patientName}</span>
            </h1>
            <p className="section-subtitle">
              Your prescription reference <strong>{submittedRx.referenceNumber}</strong> has been
              received by our pharmacy team for verification and fulfillment.
            </p>

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">Reference Number</span>
                <strong>{submittedRx.referenceNumber}</strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Status</span>
                <span className="card-pill-tag">{submittedRx.status}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Fulfillment</span>
                <strong>
                  {submittedRx.fulfillmentType === 'delivery'
                    ? `Satanpur Home Delivery (${submittedRx.distanceKm} km)`
                    : 'Store Counter Pickup (₹0)'}
                </strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Contact Phone</span>
                <span>{submittedRx.patientPhone}</span>
              </div>
              {submittedRx.addressLine && (
                <div className="auth-row-between">
                  <span className="benefit-card__desc">Address</span>
                  <span>{submittedRx.addressLine}</span>
                </div>
              )}
            </div>

            <div className="demo-notice">
              Our licensed pharmacist reviews uploaded prescriptions promptly and confirms medicine
              availability and total billing with you on {submittedRx.patientPhone}.
            </div>

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setSubmittedRx(null)}
              >
                Upload Another Prescription
              </button>
              {currentUser ? (
                <AppLink to="/account" className="btn btn--secondary">
                  View My Prescriptions
                </AppLink>
              ) : (
                <AppLink to="/" className="btn btn--secondary">
                  Back to Homepage
                </AppLink>
              )}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Prescription Medicines' }]} />
        <div className="section-header">
          <AppLink to="/#services" className="btn btn--secondary btn--sm" style={{ width: 'fit-content' }}>
            <ArrowLeft size={15} aria-hidden="true" />
            Back to Services
          </AppLink>
          <span className="eyebrow-badge">
            <Pill size={15} aria-hidden="true" />
            Rx Care Fulfillment
          </span>
          <h1 className="page-title">
            Upload <span className="text-accent">Prescription Medicines</span>
          </h1>
          <p className="section-subtitle">
            Submit a clear image of your doctor&apos;s prescription. Our licensed pharmacy team in
            Satanpur receives it directly, verifies dosage, and prepares your medicines for pickup
            or home delivery.
          </p>
        </div>

        <AeoKeyFacts
          id="rx-upload-facts"
          eyebrow="Prescription Filing Guide"
          question="How do I upload a doctor prescription (parchi) at Medicsys Pharmacy?"
          directAnswer="Capture a well-lit photo showing your doctor's name, registration number, patient details, date, and medicine list, select Store Pickup (₹0) or Satanpur Home Delivery within 15 km (first 5 km FREE, then ₹20/km), and submit securely. Our licensed pharmacist verifies Schedule H/H1 prescriptions and confirms availability before packing."
          facts={[
            { label: 'Accepted Formats', value: 'JPG, PNG, or WebP compressed safely before upload' },
            {
              label: 'Review Authority',
              value: `Licensed Pharmacist ${companyInfo.regulatory.pharmacistNameAndReg} at ${companyInfo.streetAddress}`,
            },
            { label: 'Delivery Coverage', value: 'Free Pickup or Satanpur within 15 km (first 5 km FREE, then ₹20/km)' },
            { label: 'Privacy Storage', value: 'Private non-public files accessible only to owner & reviewing staff' },
          ]}
          stepsHeading="How to Upload a Prescription in 4 Steps"
          steps={[
            { title: 'Check Doctor Signature & Date', detail: 'Ensure all medicine strengths and instructions remain sharp and uncropped.' },
            { title: 'Select & Optimize Photo', detail: 'Choose your prescription image; it compresses cleanly inside your browser.' },
            { title: 'Choose Pickup or Delivery', detail: 'Pick ₹0 Counter Pickup or Satanpur Home Delivery within 15 km (first 5 km free).' },
            { title: 'Confirm Availability by Phone', detail: 'Our pharmacy desk confirms exact items and total before dispatch.' },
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
                  <h2 className="auth-card__title">Patient Contact Details</h2>
                  <p className="benefit-card__desc">
                    We will contact you once your prescription medicines are verified.
                  </p>
                </div>
              </div>

              <div className="auth-two-col">
                <label className="field-group">
                  <span className="field-label">Patient / Customer Full Name</span>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Enter full name"
                    minLength={2}
                    maxLength={100}
                    value={patientName}
                    onChange={(e) => setPatientName(e.target.value)}
                    required
                  />
                </label>

                <label className="field-group">
                  <span className="field-label">Mobile Number</span>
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
                <span className="field-label">Email Address (Optional, for updates)</span>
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
                  <h2 className="auth-card__title">Attach Prescription Image</h2>
                  <p className="benefit-card__desc">
                    JPEG, PNG, or WebP photo. Automatically optimized while keeping handwriting crisp.
                  </p>
                </div>
              </div>

              <label className="field-group">
                <span className="field-label">Prescription Photo or Scan (Required)</span>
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

              {compressing && (
                <div className="demo-notice">
                  Optimizing prescription photo while preserving full clarity and aspect ratio...
                </div>
              )}

              {imagePreview && (
                <div className="admin-upload-preview">
                  <img src={imagePreview} alt="Uploaded prescription preview" />
                  <div>
                    <div className="tip-row-card__title">{imageFile?.name}</div>
                    <div className="benefit-card__desc">
                      {imageMeta?.compressed
                        ? `${formatByteSize(imageMeta.originalBytes)} → ${formatByteSize(
                            imageMeta.compressedBytes
                          )} (${imageMeta.savedPercent}% smaller)`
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
                  <h2 className="auth-card__title">Pickup or Home Delivery</h2>
                  <p className="benefit-card__desc">
                    Choose free Store Pickup or Satanpur village delivery (within{' '}
                    {DELIVERY_CONFIG.maxDistanceKm} km).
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
                    <span className="card-pill-tag">FREE</span>
                  </div>
                  <div className="tip-row-card__title">Pickup from Store</div>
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
                    <span className="card-pill-tag">First {DELIVERY_CONFIG.freeDistanceKm} km FREE</span>
                  </div>
                  <div className="tip-row-card__title">Delivery at Home</div>
                  <p className="benefit-card__desc">
                    {DELIVERY_CONFIG.allowedVillage} only (up to {DELIVERY_CONFIG.maxDistanceKm} km &bull; ₹{DELIVERY_CONFIG.ratePerKmInr}/km after 5 km)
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
                          {km} km ({fee === 0 ? 'FREE' : `₹${fee}`})
                        </button>
                      );
                    })}
                  </div>
                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">Village (Satanpur Only)</span>
                      <input
                        type="text"
                        className="form-input"
                        value={villageName}
                        onChange={(e) => setVillageName(e.target.value)}
                        required
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">Distance (km)</span>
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
                    <span className="field-label">House / Ward Address in Satanpur</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="House No., Ward / Tola, Satanpur"
                      minLength={5}
                      value={addressLine}
                      onChange={(e) => setAddressLine(e.target.value)}
                      required
                    />
                  </label>
                </div>
              )}

              <label className="field-group">
                <span className="field-label">Notes / Medicine Preferences (Optional)</span>
                <textarea
                  rows={3}
                  className="form-input"
                  placeholder="e.g. Need full 15-day course, call before dispatch, or known medicine allergies"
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
                    ? 'Optimizing Image...'
                    : submitting
                      ? 'Submitting Prescription...'
                      : 'Submit Prescription to Pharmacy'}
                </span>
              </button>
            </form>
          </div>

          <aside className="card account-sidebar">
            <span className="eyebrow-badge">
              <ClipboardCheck size={14} aria-hidden="true" />
              Rx Guidelines
            </span>
            <h2 className="auth-card__title">Valid Prescription Checklist</h2>
            <div className="tips-list">
              {RX_GUIDELINES.map((item) => (
                <div key={item.title} className="cart-item-row">
                  <div>
                    <div className="tip-row-card__title">{item.title}</div>
                    <div className="tip-row-card__desc">{item.desc}</div>
                  </div>
                </div>
              ))}
            </div>

            <div className="demo-notice">
              Need a fresh doctor prescription first? Book a consultation directly with our clinic
              specialists.
            </div>
            <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
              <Stethoscope size={15} aria-hidden="true" />
              <span>Book Doctor Consultancy</span>
            </AppLink>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ShieldCheck size={15} className="text-primary-brand" aria-hidden="true" />
              <span className="benefit-card__desc">
                Reviewed strictly by authorized Medicsys pharmacy personnel.
              </span>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
