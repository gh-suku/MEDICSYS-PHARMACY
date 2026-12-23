import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  FlaskConical,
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
  createLabTestRazorpayOrder,
  fetchLabTestsCatalog,
  submitLabTestBooking,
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
 * Lab Tests Booking Page (`/lab-tests`).
 */
export function LabTestsPage({
  currentUser,
  initialLabTests = null,
  initialSlots = null,
  onLabTestsLoaded = null,
}) {
  const { t } = useLanguage();
  const hasInitial = Array.isArray(initialLabTests);
  const [loading, setLoading] = useState(() => !hasInitial);
  const [labTests, setLabTests] = useState(() => (hasInitial ? initialLabTests : []));
  const [slots, setSlots] = useState(() => (Array.isArray(initialSlots) ? initialSlots : []));
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [selectedTestId, setSelectedTestId] = useState(() =>
    hasInitial && initialLabTests[0] ? initialLabTests[0].id : ''
  );
  const [totalTests, setTotalTests] = useState(() => (hasInitial ? initialLabTests.length : 0));
  const [hasMoreTests, setHasMoreTests] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState('');

  const [collectionMode, setCollectionMode] = useState('lab_visit');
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
        key: `lab-tests:0:${CATALOG_PAGE_SIZE}`,
        ttlMs: 60 * 1000,
        forceRefresh,
        fetcher: () => fetchLabTestsCatalog({ offset: 0, limit: CATALOG_PAGE_SIZE, cache: 1 }),
      });
      const loadedTests = Array.isArray(res?.labTests) ? res.labTests : [];
      const loadedSlots = Array.isArray(res?.slots) ? res.slots : [];
      setLabTests(loadedTests);
      setSlots(loadedSlots);
      setTotalTests(Number(res?.total ?? loadedTests.length));
      setHasMoreTests(Boolean(res?.hasMore));
      onLabTestsLoaded?.(loadedTests);
      setPaymentConfig(res?.paymentConfig || null);
      if (res?.paymentConfig && !res.paymentConfig.razorpayConfigured) {
        setPaymentMethod('offline');
      }
      if (loadedTests.length > 0) {
        setSelectedTestId((prev) =>
          loadedTests.some((test) => test.id === prev) ? prev : loadedTests[0].id
        );
      }
    } catch (err) {
      if (!silent) setErrorMsg(err.message || t('lab.errGeneric'));
    } finally {
      setLoading(false);
    }
  }, [onLabTestsLoaded, t]);

  const handleLoadMoreTests = async () => {
    if (loadingMore || !hasMoreTests) return;
    setLoadingMore(true);
    try {
      const res = await fetchWithCatalogCache({
        key: `lab-tests:${labTests.length}:${CATALOG_PAGE_SIZE}`,
        ttlMs: 60 * 1000,
        fetcher: () => fetchLabTestsCatalog({ offset: labTests.length, limit: CATALOG_PAGE_SIZE, cache: 1 }),
      });
      const nextTests = Array.isArray(res?.labTests) ? res.labTests : [];
      const nextSlots = Array.isArray(res?.slots) ? res.slots : [];
      setLabTests((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...nextTests.filter((x) => !seen.has(x.id))];
      });
      setSlots((prev) => {
        const seen = new Set(prev.map((s) => s.id));
        return [...prev, ...nextSlots.filter((s) => !seen.has(s.id))];
      });
      setTotalTests(Number(res?.total ?? labTests.length + nextTests.length));
      setHasMoreTests(Boolean(res?.hasMore));
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (hasInitial && initialLabTests.length > 0) return;
    loadData({ silent: hasInitial });
  }, [loadData, hasInitial, initialLabTests]);

  const categories = useMemo(() => {
    const set = new Set(['All']);
    labTests.forEach((item) => {
      if (item.category) set.add(item.category);
    });
    return [...set];
  }, [labTests]);

  const filteredTests = useMemo(() => {
    if (selectedCategory === 'All') return labTests;
    return labTests.filter((item) => item.category === selectedCategory);
  }, [labTests, selectedCategory]);

  const selectedTest = useMemo(
    () => labTests.find((item) => item.id === selectedTestId) || null,
    [labTests, selectedTestId]
  );

  const testSlots = useMemo(
    () => slots.filter((s) => s.labTestId === selectedTestId),
    [slots, selectedTestId]
  );

  const availableDates = useMemo(() => {
    const dates = [...new Set(testSlots.map((s) => s.slotDate))];
    dates.sort();
    return dates;
  }, [testSlots]);

  useEffect(() => {
    if (availableDates.length > 0 && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[0]);
    } else if (availableDates.length === 0) {
      setSelectedDate('');
    }
    setSelectedSlotId('');
  }, [selectedTestId, availableDates, selectedDate]);

  const slotsForDate = useMemo(
    () => testSlots.filter((s) => s.slotDate === selectedDate),
    [testSlots, selectedDate]
  );

  const isHomeCollection = collectionMode === 'home_collection';
  const parsedDist = Number(distanceInput);
  const collectionFee = isHomeCollection ? calculateDeliveryFeeInr(parsedDist) : 0;
  const grandTotal = selectedTest
    ? Math.round((Number(selectedTest.priceInr) + collectionFee) * 100) / 100
    : 0;

  const razorpayConfigured = paymentConfig?.razorpayConfigured !== false;

  const handleLabSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!selectedTest || !selectedSlotId) {
      setErrorMsg(t('lab.errSelectSlot'));
      return;
    }

    const basePayload = {
      labTestId: selectedTest.id,
      slotId: selectedSlotId,
      collectionMode,
      villageName: isHomeCollection ? villageName : DELIVERY_CONFIG.allowedVillage,
      addressLine: isHomeCollection ? addressLine : '',
      distanceKm: isHomeCollection ? Number(parsedDist.toFixed(2)) : 0,
      patientName,
      patientPhone,
      patientEmail,
      patientAge,
      notes,
    };

    setSubmitting(true);
    try {
      if (paymentMethod === 'offline') {
        const res = await submitLabTestBooking({
          ...basePayload,
          paymentMethod: 'offline',
        });
        setConfirmedResult(res);
        trackEvent('book_lab_test', {
          currency: 'INR',
          value: Number(selectedTest?.priceInr || 0),
          collection_mode: collectionMode,
          payment_type: 'offline',
        });
        await loadData({ forceRefresh: true });
        invalidateClientCatalogCache();
        return;
      }

      const rzpOrder = await createLabTestRazorpayOrder(basePayload);
      const checkoutResult = await openRazorpayCheckout({
        keyId: rzpOrder.keyId,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency || 'INR',
        orderId: rzpOrder.razorpayOrderId,
        orderNumber: rzpOrder.bookingNumber,
        customerName: patientName.trim(),
        customerPhone: patientPhone.trim(),
        customerEmail: patientEmail.trim(),
        fulfillmentType: isHomeCollection ? 'delivery' : 'pickup',
        themeColor: theme.colors.primary,
      });

      if (checkoutResult.status !== 'paid') {
        setErrorMsg(t('lab.errCancelled'));
        return;
      }

      const rzpRes = checkoutResult.response || {};
      const res = await submitLabTestBooking({
        ...basePayload,
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpRes.razorpay_order_id,
        razorpayPaymentId: rzpRes.razorpay_payment_id,
        razorpaySignature: rzpRes.razorpay_signature,
        checkoutToken: rzpOrder.checkoutToken,
      });
      setConfirmedResult(res);
      trackEvent('book_lab_test', {
        currency: 'INR',
        value: Number(selectedTest?.priceInr || 0),
        collection_mode: collectionMode,
        payment_type: 'razorpay',
      });
      await loadData({ forceRefresh: true });
      invalidateClientCatalogCache();
    } catch (err) {
      setErrorMsg(err.message || t('lab.errGeneric'));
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
              {t('lab.confirmedBadge')}
            </span>
            <h1 className="page-title">
              {t('lab.confirmedTitle')} <span className="text-accent">{b.patientName}</span>
            </h1>
            <p className="section-subtitle">
              {t('lab.confirmedDesc', {
                test: b.labTestName,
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
                <span className="benefit-card__desc">{t('lab.collectionMode')}</span>
                <strong>
                  {b.collectionMode === 'home_collection'
                    ? t('lab.modeHome', { km: b.distanceKm })
                    : t('lab.modeLab')}
                </strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('lab.testFee')}</span>
                <span>₹{Number(b.testFeeInr).toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">{t('lab.collectionFee')}</span>
                <span>
                  {Number(b.collectionFeeInr) === 0
                    ? t('common.free')
                    : `₹${Number(b.collectionFeeInr).toFixed(2)}`}
                </span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>{t('common.totalPaidPayable')}</strong>
                <strong>₹{Number(b.totalInr).toFixed(2)}</strong>
              </div>
            </div>

            <QrPassCard
              kind="lab_test"
              refNumber={b.bookingNumber}
              customerName={b.patientName}
              qrToken={b.qrToken}
              qrVerifyUrl={b.qrVerifyUrl}
              title={t('lab.qrTitle')}
              subtitle={t('lab.qrSubtitle')}
            />

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setConfirmedResult(null)}
              >
                {t('lab.bookAnother')}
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
          items={[{ label: t('common.home'), to: '/' }, { label: t('lab.breadcrumb') }]}
        />
        <div className="section-header">
          <span className="eyebrow-badge">
            <FlaskConical size={15} aria-hidden="true" />
            {t('lab.badge')}
          </span>
          <h1 className="page-title">
            {t('lab.titleLead')} <span className="text-accent">{t('lab.titleAccent')}</span>
          </h1>
          <p className="section-subtitle">{t('lab.subtitle')}</p>
        </div>

        <AeoKeyFacts
          id="lab-test-facts"
          eyebrow={t('lab.aeoEyebrow')}
          question={t('lab.aeoQ')}
          directAnswer={t('lab.aeoA')}
          facts={[
            { label: t('lab.aeoFact1L'), value: t('lab.aeoFact1V') },
            { label: t('lab.aeoFact2L'), value: t('lab.aeoFact2V') },
            { label: t('lab.aeoFact3L'), value: t('lab.aeoFact3V') },
            { label: t('lab.aeoFact4L'), value: t('lab.aeoFact4V') },
          ]}
          stepsHeading={t('lab.aeoStepsHeading')}
          steps={[
            { title: t('lab.aeoS1T'), detail: t('lab.aeoS1D') },
            { title: t('lab.aeoS2T'), detail: t('lab.aeoS2D') },
            { title: t('lab.aeoS3T'), detail: t('lab.aeoS3D') },
            { title: t('lab.aeoS4T'), detail: t('lab.aeoS4D') },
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
            <h2 className="auth-card__title">{t('lab.loading')}</h2>
          </div>
        ) : labTests.length === 0 ? (
          <div className="card catalog-empty-card">
            <span className="icon-circle">
              <FlaskConical size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">{t('lab.emptyTitle')}</h2>
            <p className="benefit-card__desc">{t('lab.emptyDesc')}</p>
            <div className="hero-cta-group">
              <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
                {t('common.bookDoctor')}
              </AppLink>
              <AppLink to="/" className="btn btn--secondary btn--sm">
                {t('common.backToHomepage')}
              </AppLink>
            </div>
          </div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main-col">
              <div className="catalog-category-strip" role="group" aria-label={t('lab.filterAria')}>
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
                {filteredTests.map((testItem) => {
                  const openCount = slots.filter(
                    (s) => s.labTestId === testItem.id && !s.isBooked
                  ).length;
                  const isSelected = testItem.id === selectedTestId;
                  return (
                    <button
                      key={testItem.id}
                      type="button"
                      className={`card service-select-card ${
                        isSelected ? 'service-select-card--active' : ''
                      }`}
                      onClick={() => {
                        setSelectedTestId(testItem.id);
                        setErrorMsg('');
                      }}
                    >
                      <div className="admin-row-with-thumb">
                        <img
                          src={testItem.imageUrl || '/images/products/medical-devices.svg'}
                          alt={testItem.name}
                          className="admin-item-thumb"
                          loading="lazy"
                          decoding="async"
                          onError={(e) => applySafeImageFallback(e, '/images/products/medical-devices.svg')}
                        />
                        <div>
                          <div className="tip-row-card__title">{testItem.name}</div>
                          <div className="tip-row-card__desc">
                            {testItem.sampleType} &bull;{' '}
                            {t('lab.reportLabel', { time: testItem.reportTime })}
                          </div>
                          {testItem.doctorName && (
                            <div className="benefit-card__desc">
                              {t('common.supervisedBy', { name: testItem.doctorName })}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="service-select-card__footer">
                        <span className="card-pill-tag">
                          {openCount}{' '}
                          {openCount === 1 ? t('common.openSlotSingular') : t('common.openSlotPlural')}
                        </span>
                        <strong>₹{Number(testItem.priceInr).toFixed(0)}</strong>
                      </div>
                    </button>
                  );
                })}
              </div>

              {hasMoreTests && (
                <div className="products-view-more-wrap" style={{ marginTop: 'var(--space-md)' }}>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={loadingMore}
                    onClick={handleLoadMoreTests}
                  >
                    {loadingMore ? t('common.loadingMore') : t('common.showNextMore')}
                  </button>
                </div>
              )}

              {selectedTest && (
                <form className="card checkout-step-card" onSubmit={handleLabSubmit}>
                  <div className="checkout-step-head">
                    <span className="checkout-step-num">1</span>
                    <div>
                      <h2 className="auth-card__title">
                        {t('lab.step1Title', { name: selectedTest.name })}
                      </h2>
                      <p className="benefit-card__desc">
                        {t('lab.prepLabel', { prep: selectedTest.preparation })}
                      </p>
                    </div>
                  </div>

                  {availableDates.length === 0 ? (
                    <div className="demo-notice">
                      {t('lab.noSlots', { name: selectedTest.name })}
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
                    <h2 className="auth-card__title">{t('lab.step2Title')}</h2>
                  </div>

                  <div className="checkout-option-grid">
                    <button
                      type="button"
                      className={`checkout-option-card ${
                        collectionMode === 'lab_visit' ? 'checkout-option-card--active' : ''
                      }`}
                      onClick={() => setCollectionMode('lab_visit')}
                    >
                      <div className="checkout-option-card__top">
                        <span className="icon-circle">
                          <Store size={18} aria-hidden="true" />
                        </span>
                        <span className="card-pill-tag">{t('common.free')}</span>
                      </div>
                      <div className="tip-row-card__title">{t('lab.walkInTitle')}</div>
                      <p className="benefit-card__desc">{t('lab.walkInDesc')}</p>
                    </button>

                    <button
                      type="button"
                      className={`checkout-option-card ${
                        collectionMode === 'home_collection' ? 'checkout-option-card--active' : ''
                      }`}
                      onClick={() => setCollectionMode('home_collection')}
                    >
                      <div className="checkout-option-card__top">
                        <span className="icon-circle">
                          <Home size={18} aria-hidden="true" />
                        </span>
                        <span className="card-pill-tag">{t('checkout.freeFirst5')}</span>
                      </div>
                      <div className="tip-row-card__title">{t('lab.homeTitle')}</div>
                      <p className="benefit-card__desc">
                        {t('checkout.deliveryDesc', {
                          village: DELIVERY_CONFIG.allowedVillage,
                          maxKm: DELIVERY_CONFIG.maxDistanceKm,
                          rate: DELIVERY_CONFIG.ratePerKmInr,
                        })}
                      </p>
                    </button>
                  </div>

                  {isHomeCollection && (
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
                    <span className="field-label">{t('lab.notesLabel')}</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder={t('lab.notesPlaceholder')}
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
                            {isHomeCollection ? t('lab.payOnCollection') : t('lab.payAtLab')}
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
                        ? t('lab.submitting')
                        : paymentMethod === 'razorpay'
                          ? t('doc.payAndBook', { total: grandTotal.toFixed(2) })
                          : t('lab.confirmOffline', { total: grandTotal.toFixed(2) })}
                    </span>
                  </button>
                </form>
              )}
            </div>

            <aside className="card account-sidebar checkout-summary-sidebar">
              <h2 className="auth-card__title">{t('lab.summaryTitle')}</h2>
              {selectedTest ? (
                <div className="tips-list">
                  <div className="cart-item-row">
                    <div>
                      <div className="tip-row-card__title">{selectedTest.name}</div>
                      <div className="tip-row-card__desc">
                        {selectedTest.sampleType} &bull; {selectedTest.reportTime}
                      </div>
                    </div>
                  </div>
                  <div className="cart-summary-box">
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">{t('lab.testFee')}</span>
                      <span>₹{Number(selectedTest.priceInr).toFixed(2)}</span>
                    </div>
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">{t('lab.sampleCollection')}</span>
                      <span>{collectionFee === 0 ? t('common.free') : `₹${collectionFee.toFixed(2)}`}</span>
                    </div>
                    <div className="auth-row-between checkout-total-row">
                      <strong>{t('common.totalPayable')}</strong>
                      <strong>₹{grandTotal.toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="benefit-card__desc">{t('lab.summaryEmpty')}</p>
              )}
            </aside>
          </div>
        )}

        <div className="card service-seo-overview">
          <h2 className="auth-card__title">{t('lab.seoTitle')}</h2>
          <p className="benefit-card__desc">{t('lab.seoDesc')}</p>
          <div className="service-seo-overview__grid">
            <div>
              <h3 className="benefit-card__title">{t('lab.seoC1T')}</h3>
              <p className="benefit-card__desc">
                {t('lab.seoC1D', { address: companyInfo.streetAddress })}
              </p>
            </div>
            <div>
              <h3 className="benefit-card__title">{t('lab.seoC2T')}</h3>
              <p className="benefit-card__desc">{t('lab.seoC2D')}</p>
            </div>
            <div>
              <h3 className="benefit-card__title">{t('lab.seoC3T')}</h3>
              <p className="benefit-card__desc">{t('lab.seoC3D')}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
