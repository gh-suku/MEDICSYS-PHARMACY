import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Home,
  Mail,
  ShieldCheck,
  Smartphone,
  Store,
  Wallet,
} from 'lucide-react';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { AeoKeyFacts } from '../components/AeoKeyFacts';
import { QrPassCard } from '../components/QrPassCard';
import { calculateDeliveryFeeInr, CATALOG_PAGE_SIZE, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { useLanguage } from '../i18n/LanguageProvider';
import { AppLink } from '../router/RouterContext';
import { openRazorpayCheckout } from '../services/razorpayCheckout';
import {
  createPhysiotherapyRazorpayOrder,
  fetchPhysiotherapyCatalog,
  submitPhysiotherapyBooking,
} from '../services/servicesApi';
import { theme } from '../theme/theme';
import { trackEvent } from '../utils/analytics';
import {
  applySafeImageFallback,
  fetchWithCatalogCache,
  invalidateClientCatalogCache,
} from '../utils/catalogCache';

const DISTANCE_PRESETS = [2, 5, 8, 10, 12, 15];

/**
 * Physiotherapy Booking Page (`/physiotherapy`).
 */
export function PhysiotherapyPage({
  currentUser,
  initialPhysioServices = null,
  initialSlots = null,
  onPhysioServicesLoaded = null,
}) {
  const { t } = useLanguage();
  const hasInitial = Array.isArray(initialPhysioServices);
  const [loading, setLoading] = useState(() => !hasInitial);
  const [services, setServices] = useState(() => (hasInitial ? initialPhysioServices : []));
  const [slots, setSlots] = useState(() => (Array.isArray(initialSlots) ? initialSlots : []));
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [selectedServiceId, setSelectedServiceId] = useState(() =>
    hasInitial && initialPhysioServices[0] ? initialPhysioServices[0].id : ''
  );
  const [totalServices, setTotalServices] = useState(() => (hasInitial ? initialPhysioServices.length : 0));
  const [hasMoreServices, setHasMoreServices] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');

  const [visitMode, setVisitMode] = useState('clinic_visit');
  const [villageName, setVillageName] = useState(DELIVERY_CONFIG.allowedVillage);
  const [addressLine, setAddressLine] = useState(currentUser?.addressLine || '');
  const [distanceInput, setDistanceInput] = useState('2');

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
      setAddressLine((prev) => prev || currentUser.addressLine || '');
    }
  }, [currentUser]);

  const loadData = useCallback(async ({ silent = false, forceRefresh = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchWithCatalogCache({
        key: `physio:0:${CATALOG_PAGE_SIZE}`,
        ttlMs: 60 * 1000,
        forceRefresh,
        fetcher: () => fetchPhysiotherapyCatalog({ offset: 0, limit: CATALOG_PAGE_SIZE, cache: 1 }),
      });
      const loadedServices = Array.isArray(res?.physiotherapyServices) ? res.physiotherapyServices : [];
      const loadedSlots = Array.isArray(res?.slots) ? res.slots : [];
      setServices(loadedServices);
      setSlots(loadedSlots);
      setTotalServices(Number(res?.total ?? loadedServices.length));
      setHasMoreServices(Boolean(res?.hasMore));
      onPhysioServicesLoaded?.(loadedServices);
      setPaymentConfig(res?.paymentConfig || null);
      if (res?.paymentConfig && !res.paymentConfig.razorpayConfigured) {
        setPaymentMethod('offline');
      }
      if (loadedServices.length > 0) {
        setSelectedServiceId((prev) =>
          loadedServices.some((s) => s.id === prev) ? prev : loadedServices[0].id
        );
      }
    } catch (err) {
      if (!silent) setErrorMsg(err.message || t('physio.errGeneric'));
    } finally {
      setLoading(false);
    }
  }, [onPhysioServicesLoaded, t]);

  const handleLoadMoreServices = async () => {
    if (loadingMore || !hasMoreServices) return;
    setLoadingMore(true);
    try {
      const res = await fetchWithCatalogCache({
        key: `physio:${services.length}:${CATALOG_PAGE_SIZE}`,
        ttlMs: 60 * 1000,
        fetcher: () => fetchPhysiotherapyCatalog({ offset: services.length, limit: CATALOG_PAGE_SIZE, cache: 1 }),
      });
      const nextItems = Array.isArray(res?.physiotherapyServices) ? res.physiotherapyServices : [];
      const nextSlots = Array.isArray(res?.slots) ? res.slots : [];
      setServices((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...nextItems.filter((x) => !seen.has(x.id))];
      });
      setSlots((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        return [...prev, ...nextSlots.filter((s) => !seen.has(s.id))];
      });
      setTotalServices(Number(res?.total ?? services.length + nextItems.length));
      setHasMoreServices(Boolean(res?.hasMore));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (hasInitial && initialPhysioServices.length > 0) return;
    loadData({ silent: hasInitial });
  }, [loadData, hasInitial, initialPhysioServices]);

  const categories = useMemo(() => {
    const set = new Set(['All']);
    services.forEach((s) => {
      if (s.category) set.add(s.category);
    });
    return [...set];
  }, [services]);

  const filteredServices = useMemo(() => {
    if (selectedCategory === 'All') return services;
    return services.filter((s) => s.category === selectedCategory);
  }, [services, selectedCategory]);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  const serviceSlots = useMemo(
    () => slots.filter((s) => s.physiotherapyServiceId === selectedServiceId),
    [slots, selectedServiceId]
  );

  const availableDates = useMemo(() => {
    const dates = [...new Set(serviceSlots.map((s) => s.slotDate))];
    dates.sort();
    return dates;
  }, [serviceSlots]);

  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[0]);
    } else if (availableDates.length === 0) {
      setSelectedDate('');
    }
    setSelectedSlotId('');
  }, [selectedServiceId, availableDates, selectedDate]);

  const slotsForDate = useMemo(
    () => serviceSlots.filter((s) => s.slotDate === selectedDate),
    [serviceSlots, selectedDate]
  );

  const isHomeVisit = visitMode === 'home_visit';
  const parsedDist = Number(distanceInput);
  const visitFee = isHomeVisit ? calculateDeliveryFeeInr(parsedDist) : 0;
  const grandTotal = selectedService
    ? Math.round((Number(selectedService.priceInr) + visitFee) * 100) / 100
    : 0;

  const razorpayConfigured = paymentConfig?.razorpayConfigured !== false;

  const handlePhysioSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedService || !selectedSlotId) {
      setErrorMsg(t('physio.errSelectSlot'));
      return;
    }

    const basePayload = {
      physiotherapyServiceId: selectedService.id,
      slotId: selectedSlotId,
      visitMode,
      villageName: isHomeVisit ? villageName : DELIVERY_CONFIG.allowedVillage,
      addressLine: isHomeVisit ? addressLine : '',
      distanceKm: isHomeVisit ? Number(parsedDist.toFixed(2)) : 0,
      patientName,
      patientPhone,
      patientEmail,
      patientAge,
      notes,
    };

    setSubmitting(true);
    try {
      if (paymentMethod === 'offline') {
        const res = await submitPhysiotherapyBooking({
          ...basePayload,
          paymentMethod: 'offline',
        });
        setConfirmedResult(res);
        trackEvent('book_physiotherapy', {
          currency: 'INR',
          value: Number(selectedService?.priceInr || 0),
          visit_mode: visitMode,
          payment_type: 'offline',
        });
        await loadData({ forceRefresh: true });
        invalidateClientCatalogCache();
        return;
      }

      const rzpOrder = await createPhysiotherapyRazorpayOrder(basePayload);
      const checkoutResult = await openRazorpayCheckout({
        keyId: rzpOrder.keyId,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency || 'INR',
        orderId: rzpOrder.razorpayOrderId,
        orderNumber: rzpOrder.bookingNumber,
        customerName: patientName.trim(),
        customerPhone: patientPhone.trim(),
        customerEmail: patientEmail.trim(),
        fulfillmentType: isHomeVisit ? 'delivery' : 'pickup',
        themeColor: theme.colors.primary,
      });

      if (checkoutResult.status !== 'paid') {
        setErrorMsg(t('physio.errCancelled'));
        return;
      }

      const rzpRes = checkoutResult.response || {};
      const res = await submitPhysiotherapyBooking({
        ...basePayload,
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpRes.razorpay_order_id,
        razorpayPaymentId: rzpRes.razorpay_payment_id,
        razorpaySignature: rzpRes.razorpay_signature,
        checkoutToken: rzpOrder.checkoutToken,
      });
      setConfirmedResult(res);
      trackEvent('book_physiotherapy', {
        currency: 'INR',
        value: Number(selectedService?.priceInr || 0),
        visit_mode: visitMode,
        payment_type: 'razorpay',
      });
      await loadData({ forceRefresh: true });
      invalidateClientCatalogCache();
    } catch (err) {
      setErrorMsg(err.message || t('physio.errGeneric'));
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
              {t('physio.confirmedBadge')}
            </span>
            <h1 className="page-title">
              {t('physio.confirmedTitle')} <span className="text-accent">{b.patientName}</span>
            </h1>
            <p className="section-subtitle">
              {t('physio.confirmedDesc', {
                service: b.serviceName,
                booking: b.bookingNumber,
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
                <span className="benefit-card__desc">{t('physio.sessionMode')}</span>
                <strong>
                  {b.visitMode === 'home_visit'
                    ? t('physio.modeHome', { km: b.distanceKm })
                    : t('physio.modeClinic')}
                </strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('physio.sessionFee')}</span>
                <span>₹{Number(b.sessionFeeInr).toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('physio.homeVisitFee')}</span>
                <span>
                  {Number(b.visitFeeInr) === 0 ? t('common.free') : `₹${Number(b.visitFeeInr).toFixed(2)}`}
                </span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>{t('common.totalPaidPayable')}</strong>
                <strong>₹{Number(b.totalInr).toFixed(2)}</strong>
              </div>
            </div>

            <QrPassCard
              kind="physiotherapy"
              refNumber={b.bookingNumber}
              customerName={b.patientName}
              qrToken={b.qrToken}
              qrVerifyUrl={b.qrVerifyUrl}
              title={t('physio.qrTitle')}
              subtitle={t('physio.qrSubtitle')}
            />

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setConfirmedResult(null)}
              >
                {t('physio.bookAnother')}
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
          items={[{ label: t('common.home'), to: '/' }, { label: t('nav.physiotherapy') }]}
        />
        <div className="section-header">
          <span className="eyebrow-badge">
            <Activity size={15} aria-hidden="true" />
            {t('physio.badge')}
          </span>
          <h1 className="page-title">
            {t('physio.titleLead')} <span className="text-accent">{t('physio.titleAccent')}</span>
          </h1>
          <p className="section-subtitle">{t('physio.subtitle')}</p>
        </div>

        <AeoKeyFacts
          id="physiotherapy-facts"
          eyebrow={t('physio.aeoEyebrow')}
          question={t('physio.aeoQ')}
          directAnswer={t('physio.aeoA')}
          facts={[
            { label: t('physio.aeoFact1L'), value: t('physio.aeoFact1V') },
            { label: t('physio.aeoFact2L'), value: t('physio.aeoFact2V') },
            { label: t('physio.aeoFact3L'), value: t('physio.aeoFact3V') },
            { label: t('physio.aeoFact4L'), value: t('physio.aeoFact4V') },
          ]}
          stepsHeading={t('physio.aeoStepsHeading')}
          steps={[
            { title: t('physio.aeoS1T'), detail: t('physio.aeoS1D') },
            { title: t('physio.aeoS2T'), detail: t('physio.aeoS2D') },
            { title: t('physio.aeoS3T'), detail: t('physio.aeoS3D') },
            { title: t('physio.aeoS4T'), detail: t('physio.aeoS4D') },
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
            <h2 className="auth-card__title">{t('physio.loading')}</h2>
          </div>
        ) : services.length === 0 ? (
          <div className="card catalog-empty-card">
            <span className="icon-circle">
              <Activity size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">{t('physio.emptyTitle')}</h2>
            <p className="benefit-card__desc">{t('physio.emptyDesc')}</p>
            <div className="hero-cta-group">
              <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
                {t('common.bookDoctor')}
              </AppLink>
              <AppLink to="/lab-tests" className="btn btn--secondary btn--sm">
                {t('common.bookLabTests')}
              </AppLink>
            </div>
          </div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main-col">
              <div className="catalog-category-strip" role="group" aria-label={t('physio.filterAria')}>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`policy-pill-link catalog-strip-pill ${
                      selectedCategory === cat ? 'policy-pill-link--active' : ''
                    }`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat === 'All' ? t('common.all') : cat}
                  </button>
                ))}
              </div>

              <div className="service-select-grid">
                {filteredServices.map((item) => {
                  const openCount = slots.filter(
                    (s) => s.physiotherapyServiceId === item.id && !s.isBooked
                  ).length;
                  const isSelected = item.id === selectedServiceId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`card service-select-card ${
                        isSelected ? 'service-select-card--active' : ''
                      }`}
                      onClick={() => {
                        setSelectedServiceId(item.id);
                        setErrorMsg('');
                      }}
                    >
                      <div className="admin-row-with-thumb">
                        <img
                          src={item.imageUrl || '/images/products/medical-devices.svg'}
                          alt={item.name}
                          className="admin-item-thumb"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => applySafeImageFallback(e, '/images/products/medical-devices.svg')}
                        />
                        <div>
                          <div className="tip-row-card__title">{item.name}</div>
                          <div className="tip-row-card__desc">
                            {item.therapistName} &bull; {item.sessionDuration}
                          </div>
                          {item.doctorName && (
                            <div className="benefit-card__desc">
                              {t('common.supervisedBy', { name: item.doctorName })}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="service-select-card__footer">
                        <span className="card-pill-tag">
                          {openCount}{' '}
                          {openCount === 1 ? t('common.openSlotSingular') : t('common.openSlotPlural')}
                        </span>
                        <strong>₹{Number(item.priceInr).toFixed(0)}</strong>
                      </div>
                    </button>
                  );
                })}
              </div>

              {hasMoreServices && (
                <div className="products-view-more-wrap" style={{ marginTop: 'var(--space-md)' }}>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={loadingMore}
                    onClick={handleLoadMoreServices}
                  >
                    {loadingMore ? t('common.loadingMore') : t('common.showNextMore')}
                  </button>
                </div>
              )}

              {selectedService && (
                <form className="card checkout-step-card" onSubmit={handlePhysioSubmit}>
                  <div className="checkout-step-head">
                    <span className="checkout-step-num">1</span>
                    <div>
                      <h2 className="auth-card__title">
                        {t('physio.step1Title', { name: selectedService.name })}
                      </h2>
                      <p className="benefit-card__desc">
                        {t('physio.guidanceLabel', { prep: selectedService.preparation })}
                      </p>
                    </div>
                  </div>

                  {availableDates.length === 0 ? (
                    <div className="demo-notice">
                      {t('physio.noSlots', { name: selectedService.name })}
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
                    <h2 className="auth-card__title">{t('physio.step2Title')}</h2>
                  </div>

                  <div className="checkout-option-grid">
                    <button
                      type="button"
                      className={`checkout-option-card ${
                        visitMode === 'clinic_visit' ? 'checkout-option-card--active' : ''
                      }`}
                      onClick={() => setVisitMode('clinic_visit')}
                    >
                      <div className="checkout-option-card__top">
                        <span className="icon-circle">
                          <Store size={18} aria-hidden="true" />
                        </span>
                        <span className="card-pill-tag">{t('common.free')}</span>
                      </div>
                      <div className="tip-row-card__title">{t('physio.clinicTitle')}</div>
                      <p className="benefit-card__desc">{t('physio.clinicDesc')}</p>
                    </button>

                    <button
                      type="button"
                      className={`checkout-option-card ${
                        visitMode === 'home_visit' ? 'checkout-option-card--active' : ''
                      }`}
                      onClick={() => setVisitMode('home_visit')}
                    >
                      <div className="checkout-option-card__top">
                        <span className="icon-circle">
                          <Home size={18} aria-hidden="true" />
                        </span>
                        <span className="card-pill-tag">{t('checkout.freeFirst5')}</span>
                      </div>
                      <div className="tip-row-card__title">{t('physio.homeTitle')}</div>
                      <p className="benefit-card__desc">
                        {t('checkout.deliveryDesc', {
                          village: DELIVERY_CONFIG.allowedVillage,
                          maxKm: DELIVERY_CONFIG.maxDistanceKm,
                          rate: DELIVERY_CONFIG.ratePerKmInr,
                        })}
                      </p>
                    </button>
                  </div>

                  {isHomeVisit && (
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

                  <div className="checkout-step-head">
                    <span className="checkout-step-num">3</span>
                    <h2 className="auth-card__title">{t('lab.step3Title')}</h2>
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
                        placeholder="42"
                        value={patientAge}
                        onChange={(e) => setPatientAge(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="field-group">
                    <span className="field-label">{t('physio.notesLabel')}</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder={t('physio.notesPlaceholder')}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </label>

                  <div className="checkout-step-head">
                    <span className="checkout-step-num">4</span>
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
                          <div className="tip-row-card__title">
                            {isHomeVisit ? t('physio.payOnHome') : t('physio.payAtDesk')}
                          </div>
                          <div className="tip-row-card__desc">{t('common.cashOrUpi')}</div>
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
                        ? t('physio.submitting')
                        : paymentMethod === 'razorpay'
                          ? t('physio.payAndBook', { total: grandTotal.toFixed(2) })
                          : t('physio.confirmOffline', { total: grandTotal.toFixed(2) })}
                    </span>
                  </button>
                </form>
              )}
            </div>

            <aside className="card account-sidebar checkout-summary-sidebar">
              <h2 className="auth-card__title">{t('physio.summaryTitle')}</h2>
              {selectedService ? (
                <div className="tips-list">
                  <div className="cart-item-row">
                    <div>
                      <div className="tip-row-card__title">{selectedService.name}</div>
                      <div className="tip-row-card__desc">
                        {selectedService.therapistName} &bull; {selectedService.sessionDuration}
                      </div>
                    </div>
                  </div>
                  {selectedService.description && (
                    <p className="benefit-card__desc">{selectedService.description}</p>
                  )}
                  <div className="cart-summary-box">
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">{t('physio.sessionFee')}</span>
                      <span>₹{Number(selectedService.priceInr).toFixed(2)}</span>
                    </div>
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">{t('physio.homeVisitFee')}</span>
                      <span>{visitFee === 0 ? t('common.free') : `₹${visitFee.toFixed(2)}`}</span>
                    </div>
                    <div className="auth-row-between checkout-total-row">
                      <strong>{t('common.totalPayable')}</strong>
                      <strong>₹{grandTotal.toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="benefit-card__desc">{t('physio.summaryEmpty')}</p>
              )}
            </aside>
          </div>
        )}

        <div className="card service-seo-overview">
          <h2 className="auth-card__title">{t('physio.seoTitle')}</h2>
          <p className="benefit-card__desc">{t('physio.seoDesc')}</p>
          <div className="service-seo-overview__grid">
            <div>
              <h3 className="benefit-card__title">{t('physio.seoC1T')}</h3>
              <p className="benefit-card__desc">
                {t('physio.seoC1D', { address: companyInfo.streetAddress })}
              </p>
            </div>
            <div>
              <h3 className="benefit-card__title">{t('physio.seoC2T')}</h3>
              <p className="benefit-card__desc">{t('physio.seoC2D')}</p>
            </div>
            <div>
              <h3 className="benefit-card__title">{t('physio.seoC3T')}</h3>
              <p className="benefit-card__desc">{t('physio.seoC3D')}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
