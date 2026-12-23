import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Home,
  Mail,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  User,
  Wallet,
} from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { AeoKeyFacts } from '../components/AeoKeyFacts';
import { QrPassCard } from '../components/QrPassCard';
import { CATALOG_PAGE_SIZE } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { openRazorpayCheckout } from '../services/razorpayCheckout';
import {
  createConsultationRazorpayOrder,
  fetchConsultationsCatalog,
  submitConsultationBooking,
} from '../services/servicesApi';
import { theme } from '../theme/theme';
import { trackEvent } from '../utils/analytics';
import {
  applySafeImageFallback,
  fetchWithCatalogCache,
  invalidateClientCatalogCache,
} from '../utils/catalogCache';

/**
 * Doctor Consultancy Booking Page (`/doctor-consultancy`).
 */
export function DoctorConsultancyPage({
  currentUser,
  initialDoctors = null,
  initialSlots = null,
  onDoctorsLoaded = null,
}) {
  const { t } = useLanguage();
  const hasInitial = Array.isArray(initialDoctors);
  const [loading, setLoading] = useState(() => !hasInitial);
  const [doctors, setDoctors] = useState(() => (hasInitial ? initialDoctors : []));
  const [slots, setSlots] = useState(() => (Array.isArray(initialSlots) ? initialSlots : []));
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [selectedSpecialty, setSelectedSpecialty] = useState('All');

  const [selectedDoctorId, setSelectedDoctorId] = useState(() =>
    hasInitial && initialDoctors[0] ? initialDoctors[0].id : ''
  );
  const [totalDoctors, setTotalDoctors] = useState(() => (hasInitial ? initialDoctors.length : 0));
  const [hasMoreDoctors, setHasMoreDoctors] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const [consultationMode, setConsultationMode] = useState('clinic');

  const [patientName, setPatientName] = useState(currentUser?.fullName || '');
  const [patientPhone, setPatientPhone] = useState(currentUser?.phone || '');
  const [patientEmail, setPatientEmail] = useState(currentUser?.email || '');
  const [patientAge, setPatientAge] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('razorpay');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedResult, setConfirmedResult] = useState(null);

  useEffect(() => {
    if (currentUser) {
      setPatientName((prev) => prev || currentUser.fullName || '');
      setPatientPhone((prev) => prev || currentUser.phone || '');
      setPatientEmail((prev) => prev || currentUser.email || '');
    }
  }, [currentUser]);

  const loadData = useCallback(async ({ silent = false, forceRefresh = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchWithCatalogCache({
        key: `consultations:0:${CATALOG_PAGE_SIZE}`,
        ttlMs: 60 * 1000,
        forceRefresh,
        fetcher: () => fetchConsultationsCatalog({ offset: 0, limit: CATALOG_PAGE_SIZE, cache: 1 }),
      });
      const loadedDoctors = Array.isArray(res?.doctors) ? res.doctors : [];
      const loadedSlots = Array.isArray(res?.slots) ? res.slots : [];
      setDoctors(loadedDoctors);
      setSlots(loadedSlots);
      setTotalDoctors(Number(res?.total ?? loadedDoctors.length));
      setHasMoreDoctors(Boolean(res?.hasMore));
      onDoctorsLoaded?.(loadedDoctors);
      setPaymentConfig(res?.paymentConfig || null);
      if (res?.paymentConfig && !res.paymentConfig.razorpayConfigured) {
        setPaymentMethod('offline');
      }
      if (loadedDoctors.length > 0) {
        setSelectedDoctorId((prev) =>
          loadedDoctors.some((d) => d.id === prev) ? prev : loadedDoctors[0].id
        );
      }
    } catch (err) {
      if (!silent) setErrorMsg(err.message || t('doc.errGeneric'));
    } finally {
      setLoading(false);
    }
  }, [onDoctorsLoaded, t]);

  const handleLoadMoreDoctors = async () => {
    if (loadingMore || !hasMoreDoctors) return;
    setLoadingMore(true);
    try {
      const res = await fetchWithCatalogCache({
        key: `consultations:${doctors.length}:${CATALOG_PAGE_SIZE}`,
        ttlMs: 60 * 1000,
        fetcher: () => fetchConsultationsCatalog({ offset: doctors.length, limit: CATALOG_PAGE_SIZE, cache: 1 }),
      });
      const nextDocs = Array.isArray(res?.doctors) ? res.doctors : [];
      const nextSlots = Array.isArray(res?.slots) ? res.slots : [];
      setDoctors((prev) => {
        const seen = new Set(prev.map((d) => d.id));
        return [...prev, ...nextDocs.filter((d) => !seen.has(d.id))];
      });
      setSlots((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        return [...prev, ...nextSlots.filter((s) => !seen.has(s.id))];
      });
      setTotalDoctors(Number(res?.total ?? doctors.length + nextDocs.length));
      setHasMoreDoctors(Boolean(res?.hasMore));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (hasInitial && initialDoctors.length > 0) return;
    loadData({ silent: hasInitial });
  }, [loadData, hasInitial, initialDoctors]);

  const specialties = useMemo(() => {
    const set = new Set(['All']);
    doctors.forEach((d) => {
      if (d.specialty) set.add(d.specialty);
    });
    return [...set];
  }, [doctors]);

  const filteredDoctors = useMemo(() => {
    if (selectedSpecialty === 'All') return doctors;
    return doctors.filter((d) => d.specialty === selectedSpecialty);
  }, [doctors, selectedSpecialty]);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) || null,
    [doctors, selectedDoctorId]
  );

  const doctorSlots = useMemo(
    () => slots.filter((s) => s.doctorId === selectedDoctorId),
    [slots, selectedDoctorId]
  );

  const availableDates = useMemo(() => {
    const dates = [...new Set(doctorSlots.map((s) => s.slotDate))];
    dates.sort();
    return dates;
  }, [doctorSlots]);

  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[0]);
    } else if (availableDates.length === 0) {
      setSelectedDate('');
    }
    setSelectedSlotId('');
  }, [selectedDoctorId, availableDates, selectedDate]);

  const slotsForDate = useMemo(
    () => doctorSlots.filter((s) => s.slotDate === selectedDate),
    [doctorSlots, selectedDate]
  );

  const razorpayConfigured = paymentConfig?.razorpayConfigured !== false;

  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedDoctor || !selectedSlotId) {
      setErrorMsg(t('doc.errSelectSlot'));
      return;
    }

    const basePayload = {
      doctorId: selectedDoctor.id,
      slotId: selectedSlotId,
      consultationMode,
      patientName,
      patientPhone,
      patientEmail,
      patientAge,
      notes,
    };

    setSubmitting(true);
    try {
      if (paymentMethod === 'offline') {
        const res = await submitConsultationBooking({
          ...basePayload,
          paymentMethod: 'offline',
        });
        setConfirmedResult(res);
        trackEvent('book_consultation', {
          currency: 'INR',
          value: Number(selectedDoctor?.consultationFeeInr || 0),
          consultation_mode: consultationMode,
          payment_type: 'offline',
        });
        await loadData({ forceRefresh: true });
        invalidateClientCatalogCache();
        return;
      }

      const rzpOrder = await createConsultationRazorpayOrder(basePayload);
      const checkoutResult = await openRazorpayCheckout({
        keyId: rzpOrder.keyId,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency || 'INR',
        orderId: rzpOrder.razorpayOrderId,
        orderNumber: rzpOrder.bookingNumber,
        customerName: patientName.trim(),
        customerPhone: patientPhone.trim(),
        customerEmail: patientEmail.trim(),
        fulfillmentType: 'pickup',
        themeColor: theme.colors.primary,
      });

      if (checkoutResult.status !== 'paid') {
        setErrorMsg(t('doc.errCancelled'));
        return;
      }

      const rzpRes = checkoutResult.response || {};
      const res = await submitConsultationBooking({
        ...basePayload,
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpRes.razorpay_order_id,
        razorpayPaymentId: rzpRes.razorpay_payment_id,
        razorpaySignature: rzpRes.razorpay_signature,
        checkoutToken: rzpOrder.checkoutToken,
      });
      setConfirmedResult(res);
      trackEvent('book_consultation', {
        currency: 'INR',
        value: Number(selectedDoctor?.consultationFeeInr || 0),
        consultation_mode: consultationMode,
        payment_type: 'razorpay',
      });
      await loadData({ forceRefresh: true });
      invalidateClientCatalogCache();
    } catch (err) {
      setErrorMsg(err.message || t('doc.errGeneric'));
      await loadData({ forceRefresh: true });
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedResult?.booking) {
    const b = confirmedResult.booking;
    return (
      <section className="section page-hero-surface checkout-page-section">
        <div className="container">
          <div className="card checkout-confirmation-card">
            <span className="eyebrow-badge">
              <CheckCircle2 size={15} aria-hidden="true" />
              {t('doc.confirmedBadge')}
            </span>
            <h1 className="page-title">
              {t('doc.confirmedTitle')} <span className="text-accent">{b.patientName}</span>
            </h1>
            <p className="section-subtitle">
              {t('doc.confirmedDesc', {
                booking: b.bookingNumber,
                doctor: b.doctorName,
                specialty: b.doctorSpecialty,
                date: b.slotDate,
                time: b.slotTime,
              })}
            </p>

            {confirmedResult.emailNotification?.sent && (
              <div className="auth-success-box" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Mail size={16} aria-hidden="true" />
                  <span>
                    {t('common.invoiceEmailed', {
                      fromEmail: confirmedResult.emailNotification.fromEmail,
                      toEmail: b.patientEmail,
                    })}
                  </span>
                </span>
              </div>
            )}

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('doc.modeLabel')}</span>
                <strong>{b.consultationMode === 'online' ? t('doc.modeOnline') : t('doc.modeClinic')}</strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('doc.paymentStatus')}</span>
                <strong>
                  {b.paymentMethod === 'razorpay' ? `Razorpay (${b.paymentReference})` : t('doc.payAtClinic')}{' '}
                  &bull; {b.paymentStatus.toUpperCase()}
                </strong>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>{t('doc.consultationFee')}</strong>
                <strong>₹{Number(b.feeInr).toFixed(2)}</strong>
              </div>
            </div>

            <QrPassCard
              kind="doctor"
              refNumber={b.bookingNumber}
              customerName={b.patientName}
              qrToken={b.qrToken}
              qrVerifyUrl={b.qrVerifyUrl}
              title={t('doc.qrTitle')}
              subtitle={t('doc.qrSubtitle')}
            />

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setConfirmedResult(null)}
              >
                {t('doc.bookAnother')}
              </button>
              <AppLink to="/" className="btn btn--secondary">
                <Home size={16} aria-hidden="true" />
                <span>{t('common.backToHomepage')}</span>
              </AppLink>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section page-hero-surface catalog-page-section">
      <div className="container">
        <Breadcrumbs
          items={[{ label: t('common.home'), to: '/' }, { label: t('doc.badge') }]}
        />
        <div className="section-header">
          <span className="eyebrow-badge">
            <Stethoscope size={15} aria-hidden="true" />
            {t('doc.badge')}
          </span>
          <h1 className="page-title">
            {t('doc.titleLead')} <span className="text-accent">{t('doc.titleAccent')}</span>
          </h1>
          <p className="section-subtitle">{t('doc.subtitle')}</p>
        </div>

        <AeoKeyFacts
          id="consult-booking-facts"
          eyebrow={t('doc.aeoEyebrow')}
          question={t('doc.aeoQ')}
          directAnswer={t('doc.aeoA', { address: companyInfo.streetAddress })}
          facts={[
            { label: t('doc.aeoFact1L'), value: t('doc.aeoFact1V') },
            { label: t('doc.aeoFact2L'), value: t('doc.aeoFact2V') },
            { label: t('doc.aeoFact3L'), value: t('doc.aeoFact3V') },
            {
              label: t('doc.aeoFact4L'),
              value: t('doc.aeoFact4V', { address: companyInfo.streetAddress }),
            },
          ]}
          stepsHeading={t('doc.aeoStepsHeading')}
          steps={[
            { title: t('doc.aeoS1T'), detail: t('doc.aeoS1D') },
            { title: t('doc.aeoS2T'), detail: t('doc.aeoS2D') },
            { title: t('doc.aeoS3T'), detail: t('doc.aeoS3D') },
            { title: t('doc.aeoS4T'), detail: t('doc.aeoS4D') },
          ]}
        />

        {errorMsg && (
          <div className="auth-error-box" style={{ marginBottom: 'var(--space-md)' }} role="alert">
            <AlertCircle size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="card catalog-empty-card">
            <h2 className="auth-card__title">{t('doc.loading')}</h2>
          </div>
        ) : doctors.length === 0 ? (
          <div className="card catalog-empty-card">
            <span className="icon-circle">
              <Stethoscope size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">{t('doc.emptyTitle')}</h2>
            <p className="benefit-card__desc">{t('doc.emptyDesc')}</p>
            <div className="hero-cta-group">
              <AppLink to="/prescription-medicines" className="btn btn--primary btn--sm">
                {t('common.uploadRx')}
              </AppLink>
              <AppLink to="/" className="btn btn--secondary btn--sm">
                {t('common.backToHomepage')}
              </AppLink>
            </div>
          </div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main-col">
              <div className="catalog-category-strip" role="group" aria-label={t('doc.filterAria')}>
                {specialties.map((spec) => (
                  <button
                    key={spec}
                    type="button"
                    className={`policy-pill-link catalog-strip-pill ${
                      selectedSpecialty === spec ? 'policy-pill-link--active' : ''
                    }`}
                    onClick={() => setSelectedSpecialty(spec)}
                  >
                    {spec === 'All' ? t('common.all') : spec}
                  </button>
                ))}
              </div>

              <div className="service-select-grid">
                {filteredDoctors.map((doc) => {
                  const openCount = slots.filter(
                    (s) => s.doctorId === doc.id && !s.isBooked
                  ).length;
                  const isSelected = doc.id === selectedDoctorId;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      className={`card service-select-card ${
                        isSelected ? 'service-select-card--active' : ''
                      }`}
                      onClick={() => {
                        setSelectedDoctorId(doc.id);
                        setErrorMsg('');
                      }}
                    >
                      <div className="admin-row-with-thumb">
                        <img
                          src={doc.imageUrl || '/images/doctor.png'}
                          alt={doc.fullName}
                          className="admin-item-thumb"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => applySafeImageFallback(e, '/images/doctor.png')}
                        />
                        <div>
                          <div className="tip-row-card__title">{doc.fullName}</div>
                          <div className="tip-row-card__desc">
                            {doc.specialty} &bull; {doc.qualification}
                          </div>
                          {doc.experienceYears > 0 && (
                            <div className="benefit-card__desc">
                              {t('common.yearsExp', { years: doc.experienceYears })}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="service-select-card__footer">
                        <span className="card-pill-tag">
                          {openCount}{' '}
                          {openCount === 1 ? t('common.openSlotSingular') : t('common.openSlotPlural')}
                        </span>
                        <strong>₹{Number(doc.consultationFeeInr).toFixed(0)}</strong>
                      </div>
                    </button>
                  );
                })}
              </div>

              {hasMoreDoctors && (
                <div className="products-view-more-wrap" style={{ marginTop: 'var(--space-md)' }}>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={loadingMore}
                    onClick={handleLoadMoreDoctors}
                  >
                    {loadingMore ? t('common.loadingMore') : t('common.showNextMore')}
                  </button>
                </div>
              )}

              {selectedDoctor && (
                <form className="card checkout-step-card" onSubmit={handleBookingSubmit}>
                  <div className="checkout-step-head">
                    <span className="checkout-step-num">1</span>
                    <div>
                      <h2 className="auth-card__title">
                        {t('doc.step1Title', { name: selectedDoctor.fullName })}
                      </h2>
                      {selectedDoctor.bio && (
                        <p className="benefit-card__desc">{selectedDoctor.bio}</p>
                      )}
                    </div>
                  </div>

                  {availableDates.length === 0 ? (
                    <div className="demo-notice">
                      {t('doc.noSlots', { name: selectedDoctor.fullName })}
                    </div>
                  ) : (
                    <>
                      <div>
                        <span
                          className="field-label"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}
                        >
                          <Calendar size={14} aria-hidden="true" />
                          {t('common.availableDates')}
                        </span>
                        <div className="checkout-distance-pills">
                          {availableDates.map((d) => (
                            <button
                              key={d}
                              type="button"
                              className={`policy-pill-link ${
                                selectedDate === d ? 'policy-pill-link--active' : ''
                              }`}
                              onClick={() => {
                                setSelectedDate(d);
                                setSelectedSlotId('');
                              }}
                            >
                              {d}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <span
                          className="field-label"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}
                        >
                          <Clock size={14} aria-hidden="true" />
                          {t('common.timeSlotsLocked', { date: selectedDate })}
                        </span>
                        <div className="slot-picker-grid">
                          {slotsForDate.map((slot) => {
                            const active = selectedSlotId === slot.id;
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                disabled={slot.isBooked || submitting}
                                className={`slot-pill-btn ${
                                  slot.isBooked
                                    ? 'slot-pill-btn--booked'
                                    : active
                                      ? 'slot-pill-btn--active'
                                      : ''
                                }`}
                                onClick={() => setSelectedSlotId(slot.id)}
                              >
                                <span>{slot.slotTime}</span>
                                <span className="slot-pill-btn__tag">
                                  {slot.isBooked
                                    ? t('common.booked')
                                    : active
                                      ? t('common.selected')
                                      : t('common.open')}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}

                  <div className="checkout-step-head">
                    <span className="checkout-step-num">2</span>
                    <h2 className="auth-card__title">{t('doc.step2Title')}</h2>
                  </div>

                  <div className="checkout-option-grid">
                    <button
                      type="button"
                      className={`checkout-option-card ${
                        consultationMode === 'clinic' ? 'checkout-option-card--active' : ''
                      }`}
                      onClick={() => setConsultationMode('clinic')}
                    >
                      <div className="tip-row-card__title">{t('doc.clinicMode')}</div>
                      <p className="benefit-card__desc">{t('doc.clinicModeDesc')}</p>
                    </button>
                    <button
                      type="button"
                      className={`checkout-option-card ${
                        consultationMode === 'online' ? 'checkout-option-card--active' : ''
                      }`}
                      onClick={() => setConsultationMode('online')}
                    >
                      <div className="tip-row-card__title">{t('doc.onlineMode')}</div>
                      <p className="benefit-card__desc">{t('doc.onlineModeDesc')}</p>
                    </button>
                  </div>

                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">{t('common.patientFullName')}</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder={t('common.patientNamePlaceholder')}
                        minLength={2}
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

                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">
                        {t('common.emailInvoiceLabel', { email: 'account@medicsyspharmacy.in' })}
                      </span>
                      <input
                        type="email"
                        className="form-input"
                        placeholder="you@example.com"
                        value={patientEmail}
                        onChange={(e) => setPatientEmail(e.target.value)}
                        required={paymentMethod === 'razorpay'}
                      />
                    </label>
                    <label className="field-group">
                      <span className="field-label">{t('common.ageOptional')}</span>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        className="form-input"
                        placeholder="34"
                        value={patientAge}
                        onChange={(e) => setPatientAge(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="field-group">
                    <span className="field-label">{t('doc.notesLabel')}</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder={t('doc.notesPlaceholder')}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </label>

                  <div className="checkout-step-head">
                    <span className="checkout-step-num">3</span>
                    <h2 className="auth-card__title">{t('common.paymentMethod')}</h2>
                  </div>

                  <div className="checkout-pay-list">
                    <button
                      type="button"
                      disabled={!razorpayConfigured || submitting}
                      className={`checkout-pay-row ${
                        paymentMethod === 'razorpay' ? 'checkout-pay-row--active' : ''
                      }`}
                      onClick={() => setPaymentMethod('razorpay')}
                    >
                      <div className="checkout-pay-row__left">
                        <span className="icon-circle">
                          <Smartphone size={17} aria-hidden="true" />
                        </span>
                        <div>
                          <div className="tip-row-card__title">{t('common.razorpayTitle')}</div>
                          <div className="tip-row-card__desc">{t('common.razorpaySlotDesc')}</div>
                        </div>
                      </div>
                      <span className="card-pill-tag">
                        {paymentConfig?.razorpayMode === 'test'
                          ? t('common.testMode')
                          : t('common.upiCards')}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting}
                      className={`checkout-pay-row ${
                        paymentMethod === 'offline' ? 'checkout-pay-row--active' : ''
                      }`}
                      onClick={() => setPaymentMethod('offline')}
                    >
                      <div className="checkout-pay-row__left">
                        <span className="icon-circle">
                          <Wallet size={17} aria-hidden="true" />
                        </span>
                        <div>
                          <div className="tip-row-card__title">{t('doc.payAtClinic')}</div>
                          <div className="tip-row-card__desc">{t('doc.payAtClinicDesc')}</div>
                        </div>
                      </div>
                      <span className="card-pill-tag">{t('common.offline')}</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="btn btn--accent"
                    disabled={submitting || !selectedSlotId}
                  >
                    <ShieldCheck size={17} aria-hidden="true" />
                    <span>
                      {submitting
                        ? t('doc.submitting')
                        : paymentMethod === 'razorpay'
                          ? t('doc.payAndBook', {
                              total: Number(selectedDoctor.consultationFeeInr).toFixed(2),
                            })
                          : t('doc.confirmBooking', {
                              total: Number(selectedDoctor.consultationFeeInr).toFixed(2),
                            })}
                    </span>
                  </button>
                </form>
              )}
            </div>

            <aside className="card account-sidebar checkout-summary-sidebar">
              <h2 className="auth-card__title">{t('doc.summaryTitle')}</h2>
              {selectedDoctor ? (
                <div className="tips-list">
                  <div className="cart-item-row">
                    <div className="admin-row-with-thumb">
                      <span className="icon-circle">
                        <User size={18} aria-hidden="true" />
                      </span>
                      <div>
                        <div className="tip-row-card__title">{selectedDoctor.fullName}</div>
                        <div className="tip-row-card__desc">{selectedDoctor.specialty}</div>
                      </div>
                    </div>
                  </div>

                  <div className="cart-summary-box">
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">{t('common.selectedDate')}</span>
                      <strong>{selectedDate || t('common.pickDate')}</strong>
                    </div>
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">{t('common.timeSlot')}</span>
                      <strong>
                        {slotsForDate.find((s) => s.id === selectedSlotId)?.slotTime ||
                          t('common.pickSlot')}
                      </strong>
                    </div>
                    <div className="auth-row-between checkout-total-row">
                      <strong>{t('doc.consultationFee')}</strong>
                      <strong>₹{Number(selectedDoctor.consultationFeeInr).toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="benefit-card__desc">{t('doc.summaryEmpty')}</p>
              )}
            </aside>
          </div>
        )}

        <div className="card service-seo-overview">
          <h2 className="auth-card__title">{t('doc.seoTitle')}</h2>
          <p className="benefit-card__desc">
            {t('doc.seoDesc', { address: companyInfo.address })}
          </p>
          <div className="service-seo-overview__grid">
            <div>
              <h3 className="benefit-card__title">{t('doc.seoC1T')}</h3>
              <p className="benefit-card__desc">{t('doc.seoC1D')}</p>
            </div>
            <div>
              <h3 className="benefit-card__title">{t('doc.seoC2T')}</h3>
              <p className="benefit-card__desc">{t('doc.seoC2D')}</p>
            </div>
            <div>
              <h3 className="benefit-card__title">{t('doc.seoC3T')}</h3>
              <p className="benefit-card__desc">{t('doc.seoC3D')}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
