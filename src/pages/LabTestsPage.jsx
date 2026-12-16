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
import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { openRazorpayCheckout } from '../services/razorpayCheckout';
import {
  createLabTestRazorpayOrder,
  fetchLabTestsCatalog,
  submitLabTestBooking,
} from '../services/servicesApi';
import { theme } from '../theme/theme';
import { trackEvent } from '../utils/analytics';

const DISTANCE_PRESETS = [2, 5, 8, 10, 12, 15];

/**
 * Lab Tests Booking Page (`/lab-tests`).
 * Lists Admin-added diagnostic lab tests, daily available slots (with single-booking lock),
 * Walk-in vs Satanpur Home Sample Collection, Razorpay payment + invoice email, and QR Pass.
 */
export function LabTestsPage({
  currentUser,
  initialLabTests = null,
  initialSlots = null,
  onLabTestsLoaded = null,
}) {
  const hasInitial = Array.isArray(initialLabTests);
  const [loading, setLoading] = useState(() => !hasInitial);
  const [labTests, setLabTests] = useState(() => (hasInitial ? initialLabTests : []));
  const [slots, setSlots] = useState(() => (Array.isArray(initialSlots) ? initialSlots : []));
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [selectedTestId, setSelectedTestId] = useState(() =>
    hasInitial && initialLabTests[0] ? initialLabTests[0].id : ''
  );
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

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchLabTestsCatalog();
      const loadedTests = Array.isArray(res?.labTests) ? res.labTests : [];
      const loadedSlots = Array.isArray(res?.slots) ? res.slots : [];
      setLabTests(loadedTests);
      setSlots(loadedSlots);
      onLabTestsLoaded?.(loadedTests);
      setPaymentConfig(res?.paymentConfig || null);
      if (res?.paymentConfig && !res.paymentConfig.razorpayConfigured) {
        setPaymentMethod('offline');
      }
      if (loadedTests.length > 0) {
        setSelectedTestId((prev) =>
          loadedTests.some((t) => t.id === prev) ? prev : loadedTests[0].id
        );
      }
    } catch (err) {
      if (!silent) setErrorMsg(err.message || 'Unable to load available lab tests.');
    } finally {
      setLoading(false);
    }
  }, [onLabTestsLoaded]);

  useEffect(() => {
    loadData({ silent: hasInitial });
  }, [loadData, hasInitial]);

  const categories = useMemo(() => {
    const set = new Set(['All']);
    labTests.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return [...set];
  }, [labTests]);

  const filteredTests = useMemo(() => {
    if (selectedCategory === 'All') return labTests;
    return labTests.filter((t) => t.category === selectedCategory);
  }, [labTests, selectedCategory]);

  const selectedTest = useMemo(
    () => labTests.find((t) => t.id === selectedTestId) || null,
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
      setErrorMsg('Please select a lab test and an available time slot.');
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
        await loadData();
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
        setErrorMsg('Payment was cancelled. The selected lab slot was not booked.');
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
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to confirm your lab test booking.');
      await loadData();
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
              Lab Test Booked
            </span>
            <h1 className="page-title">
              Booking Confirmed, <span className="text-accent">{b.patientName}</span>
            </h1>
            <p className="section-subtitle">
              Your lab test <strong>{b.labTestName}</strong> ({b.bookingNumber}) is scheduled for{' '}
              <strong>
                {b.slotDate} &bull; {b.slotTime}
              </strong>
              .
            </p>

            {confirmedResult.emailNotification?.sent && (
              <div className="auth-success-box" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <Mail size={16} aria-hidden="true" />
                  <span>
                    Payment invoice PDF emailed from{' '}
                    <strong>{confirmedResult.emailNotification.fromEmail}</strong> to{' '}
                    <strong>{b.patientEmail}</strong>.
                  </span>
                </span>
              </div>
            )}

            <div className="cart-summary-box">
              <div className="auth-row-between">
                <span className="benefit-card__desc">Collection Mode</span>
                <strong>
                  {b.collectionMode === 'home_collection'
                    ? `Home Sample Collection (${b.distanceKm} km)`
                    : 'Walk-in Lab Visit (Satanpur)'}
                </strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Test Fee</span>
                <span>₹{Number(b.testFeeInr).toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Collection Fee</span>
                <span>{Number(b.collectionFeeInr) === 0 ? 'FREE' : `₹${Number(b.collectionFeeInr).toFixed(2)}`}</span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>Total Paid / Payable</strong>
                <strong>₹{Number(b.totalInr).toFixed(2)}</strong>
              </div>
            </div>

            <QrPassCard
              kind="lab_test"
              refNumber={b.bookingNumber}
              customerName={b.patientName}
              qrToken={b.qrToken}
              qrVerifyUrl={b.qrVerifyUrl}
              title="Lab Test QR Pass"
              subtitle="Present this QR pass at sample collection or lab counter so staff can mark it Done."
            />

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setConfirmedResult(null)}
              >
                Book Another Lab Test
              </button>
              <AppLink to="/" className="btn btn--secondary">
                <Home size={16} aria-hidden="true" />
                <span>Back to Homepage</span>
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
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Diagnostic Lab Tests' }]} />
        <div className="section-header">
          <span className="eyebrow-badge">
            <FlaskConical size={15} aria-hidden="true" />
            Diagnostic Lab Tests
          </span>
          <h1 className="page-title">
            Book <span className="text-accent">Lab Tests &amp; Diagnostics</span>
          </h1>
          <p className="section-subtitle">
            Select a diagnostic test, reserve a daily time slot, and pay securely online.
            Once booked by a patient, that slot is immediately blocked.
          </p>
        </div>

        <AeoKeyFacts
          id="lab-test-facts"
          eyebrow="Diagnostic & Home Pickup Guide"
          question="How do I book a lab test with home sample collection in Satanpur?"
          directAnswer="Select your required diagnostic blood or wellness test below, choose either Walk-in Lab Visit (₹0 extra fee) or Home Sample Collection within 15 km of Satanpur (first 5 km FREE, then ₹20/km), pick an available slot, and confirm via Razorpay online or cash/UPI at collection."
          facts={[
            { label: 'Collection Modes', value: 'Walk-in Lab Visit (Free) or Home Collection (Satanpur ≤ 15 km)' },
            { label: 'Home Pickup Charge', value: 'First 5 km FREE, then ₹20/km up to 15 km' },
            { label: 'Preparation Guidance', value: 'Check fasting or sample notes displayed on each test card' },
            { label: 'Report Delivery', value: 'Digital report via registered contact & printed copy at desk' },
          ]}
          stepsHeading="How to Schedule Lab Sample Collection"
          steps={[
            { title: 'Pick Required Diagnostic Test', detail: 'Inspect sample type, fasting note, and turnaround time.' },
            { title: 'Choose Walk-in or Home Pickup', detail: 'Select Ward Number 01 lab visit (₹0) or Satanpur doorstep pickup (first 5 km free, ≤ 15 km).' },
            { title: 'Reserve Daily Collection Slot', detail: 'Slots lock automatically to prevent double booking.' },
            { title: 'Receive Verified Reports', detail: 'Reports share digitally within listed test turnaround times.' },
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
            <h2 className="auth-card__title">Loading Lab Tests &amp; Daily Slots...</h2>
          </div>
        ) : labTests.length === 0 ? (
          <div className="card catalog-empty-card">
            <span className="icon-circle">
              <FlaskConical size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">Diagnostic Schedule Updating</h2>
            <p className="benefit-card__desc">
              Diagnostic test packages and daily sample collection slots are currently being updated.
              Please check back shortly or explore our pharmacy services.
            </p>
            <div className="hero-cta-group">
              <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
                Book Doctor Consultancy
              </AppLink>
              <AppLink to="/" className="btn btn--secondary btn--sm">
                Back to Homepage
              </AppLink>
            </div>
          </div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main-col">
              <div className="catalog-category-strip" role="group" aria-label="Filter lab tests">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`policy-pill-link catalog-strip-pill ${
                      selectedCategory === cat ? 'policy-pill-link--active' : ''
                    }`}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat}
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
                        />
                        <div>
                          <div className="tip-row-card__title">{testItem.name}</div>
                          <div className="tip-row-card__desc">
                            {testItem.sampleType} &bull; Report: {testItem.reportTime}
                          </div>
                          {testItem.doctorName && (
                            <div className="benefit-card__desc">
                              Supervised by {testItem.doctorName}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="service-select-card__footer">
                        <span className="card-pill-tag">
                          {openCount} {openCount === 1 ? 'Open Slot' : 'Open Slots'}
                        </span>
                        <strong>₹{Number(testItem.priceInr).toFixed(0)}</strong>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedTest && (
                <form className="card checkout-step-card" onSubmit={handleLabSubmit}>
                  <div className="checkout-step-head">
                    <span className="checkout-step-num">1</span>
                    <div>
                      <h2 className="auth-card__title">
                        Select Date &amp; Time Slot for {selectedTest.name}
                      </h2>
                      <p className="benefit-card__desc">
                        Preparation: {selectedTest.preparation}
                      </p>
                    </div>
                  </div>

                  {availableDates.length === 0 ? (
                    <div className="demo-notice">
                      No upcoming lab slots have been added for {selectedTest.name} yet.
                    </div>
                  ) : (
                    <>
                      <div>
                        <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                          <Calendar size={14} aria-hidden="true" />
                          Available Dates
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
                        <span className="field-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                          <Clock size={14} aria-hidden="true" />
                          Time Slots ({selectedDate}) — Booked slots are locked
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
                                  {slot.isBooked ? 'Booked' : active ? 'Selected' : 'Open'}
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
                    <h2 className="auth-card__title">Sample Collection Mode</h2>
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
                        <span className="card-pill-tag">FREE</span>
                      </div>
                      <div className="tip-row-card__title">Walk-in Lab Visit</div>
                      <p className="benefit-card__desc">Satanpur Diagnostic Counter</p>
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
                        <span className="card-pill-tag">First {DELIVERY_CONFIG.freeDistanceKm} km FREE</span>
                      </div>
                      <div className="tip-row-card__title">Home Sample Collection</div>
                      <p className="benefit-card__desc">
                        {DELIVERY_CONFIG.allowedVillage} only (max {DELIVERY_CONFIG.maxDistanceKm} km &bull; ₹{DELIVERY_CONFIG.ratePerKmInr}/km after 5 km)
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

                  <div className="checkout-step-head">
                    <span className="checkout-step-num">3</span>
                    <h2 className="auth-card__title">Patient Details</h2>
                  </div>

                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">Patient Full Name</span>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Enter patient name"
                        minLength={2}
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

                  <div className="auth-two-col">
                    <label className="field-group">
                      <span className="field-label">
                        Email (for Invoice from account@medicsyspharmacy.in)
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
                      <span className="field-label">Age (Optional)</span>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        className="form-input"
                        placeholder="e.g. 42"
                        value={patientAge}
                        onChange={(e) => setPatientAge(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="field-group">
                    <span className="field-label">Additional Notes (Optional)</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Doctor referral or sample preference"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </label>

                  <div className="checkout-step-head">
                    <span className="checkout-step-num">4</span>
                    <h2 className="auth-card__title">Payment Method</h2>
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
                          <div className="tip-row-card__title">Razorpay Online Payment</div>
                          <div className="tip-row-card__desc">
                            Instant slot confirmation + PDF invoice emailed
                          </div>
                        </div>
                      </div>
                      <span className="card-pill-tag">
                        {paymentConfig?.razorpayMode === 'test' ? 'Test Mode' : 'UPI / Cards'}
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
                            {isHomeCollection ? 'Pay on Sample Collection' : 'Pay at Lab Counter'}
                          </div>
                          <div className="tip-row-card__desc">Cash or UPI</div>
                        </div>
                      </div>
                      <span className="card-pill-tag">Offline</span>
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
                        ? 'Confirming Lab Test...'
                        : paymentMethod === 'razorpay'
                          ? `Pay ₹${grandTotal.toFixed(2)} & Book Slot`
                          : `Confirm Lab Booking (₹${grandTotal.toFixed(2)})`}
                    </span>
                  </button>
                </form>
              )}
            </div>

            <aside className="card account-sidebar checkout-summary-sidebar">
              <h2 className="auth-card__title">Lab Booking Summary</h2>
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
                      <span className="benefit-card__desc">Test Fee</span>
                      <span>₹{Number(selectedTest.priceInr).toFixed(2)}</span>
                    </div>
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">Sample Collection</span>
                      <span>{collectionFee === 0 ? 'FREE' : `₹${collectionFee.toFixed(2)}`}</span>
                    </div>
                    <div className="auth-row-between checkout-total-row">
                      <strong>Total Payable</strong>
                      <strong>₹{grandTotal.toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="benefit-card__desc">Select a lab test to view pricing and slots.</p>
              )}
            </aside>
          </div>
        )}

        <div className="card service-seo-overview">
          <h2 className="auth-card__title">Diagnostic Lab Tests &amp; Home Sample Collection</h2>
          <p className="benefit-card__desc">
            Schedule blood tests and routine health checkups at Medicsys Pharmacy in Satanpur,
            Samastipur. Choose free walk-in lab collection or home sample pickup strictly within
            15 km of Satanpur (first 5 km FREE, then ₹20/km), open everyday 8:00 AM to 10:00 PM.
          </p>
          <div className="service-seo-overview__grid">
            <div>
              <h3 className="benefit-card__title">Satanpur Home Sample Pickup</h3>
              <p className="benefit-card__desc">
                Trained sample collection across Satanpur (up to 15 km radius: first 5 km FREE,
                then ₹20/km) or zero collection charge when you visit our {companyInfo.streetAddress}{' '}
                counter.
              </p>
            </div>
            <div>
              <h3 className="benefit-card__title">Dedicated Daily Time Slots</h3>
              <p className="benefit-card__desc">
                Morning fasting and regular daily test slots lock automatically after booking to
                avoid overlapping home visits or waiting room delays.
              </p>
            </div>
            <div>
              <h3 className="benefit-card__title">Transparent Billing &amp; QR Check-In</h3>
              <p className="benefit-card__desc">
                Server-verified test fees, instant booking confirmation, PDF email receipts, and
                a verifiable QR pass scanned by staff during sample collection.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
