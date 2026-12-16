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
import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../data/catalogDefaults';
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { openRazorpayCheckout } from '../services/razorpayCheckout';
import {
  createPhysiotherapyRazorpayOrder,
  fetchPhysiotherapyCatalog,
  submitPhysiotherapyBooking,
} from '../services/servicesApi';
import { theme } from '../theme/theme';
import { trackEvent } from '../utils/analytics';

const DISTANCE_PRESETS = [2, 5, 8, 10, 12, 15];

/**
 * Physiotherapy Booking Page (`/physiotherapy`).
 * Lists Admin-added physiotherapy programs, daily available slots (with single-booking lock),
 * In-Clinic Visit vs Satanpur Home Visit, Razorpay payment + invoice email, and QR Pass.
 */
export function PhysiotherapyPage({
  currentUser,
  initialPhysioServices = null,
  initialSlots = null,
  onPhysioServicesLoaded = null,
}) {
  const hasInitial = Array.isArray(initialPhysioServices);
  const [loading, setLoading] = useState(() => !hasInitial);
  const [services, setServices] = useState(() => (hasInitial ? initialPhysioServices : []));
  const [slots, setSlots] = useState(() => (Array.isArray(initialSlots) ? initialSlots : []));
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [selectedCategory, setSelectedCategory] = useState('All');

  const [selectedServiceId, setSelectedServiceId] = useState(() =>
    hasInitial && initialPhysioServices[0] ? initialPhysioServices[0].id : ''
  );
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

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchPhysiotherapyCatalog();
      const loadedServices = Array.isArray(res?.physiotherapyServices) ? res.physiotherapyServices : [];
      const loadedSlots = Array.isArray(res?.slots) ? res.slots : [];
      setServices(loadedServices);
      setSlots(loadedSlots);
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
      if (!silent) setErrorMsg(err.message || 'Unable to load available physiotherapy sessions.');
    } finally {
      setLoading(false);
    }
  }, [onPhysioServicesLoaded]);

  useEffect(() => {
    loadData({ silent: hasInitial });
  }, [loadData, hasInitial]);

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
      setErrorMsg('Please select a physiotherapy session and an available time slot.');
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
        await loadData();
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
        setErrorMsg('Payment was cancelled. The selected physiotherapy slot was not booked.');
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
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to confirm your physiotherapy booking.');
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
              Physiotherapy Session Booked
            </span>
            <h1 className="page-title">
              Booking Confirmed, <span className="text-accent">{b.patientName}</span>
            </h1>
            <p className="section-subtitle">
              Your session <strong>{b.serviceName}</strong> ({b.bookingNumber}) is scheduled for{' '}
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
                <span className="benefit-card__desc">Session Mode</span>
                <strong>
                  {b.visitMode === 'home_visit'
                    ? `Home Physiotherapy Visit (${b.distanceKm} km)`
                    : 'In-Clinic Physiotherapy Session (Satanpur)'}
                </strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Session Fee</span>
                <span>₹{Number(b.sessionFeeInr).toFixed(2)}</span>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Home Visit Fee</span>
                <span>{Number(b.visitFeeInr) === 0 ? 'FREE' : `₹${Number(b.visitFeeInr).toFixed(2)}`}</span>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>Total Paid / Payable</strong>
                <strong>₹{Number(b.totalInr).toFixed(2)}</strong>
              </div>
            </div>

            <QrPassCard
              kind="physiotherapy"
              refNumber={b.bookingNumber}
              customerName={b.patientName}
              qrToken={b.qrToken}
              qrVerifyUrl={b.qrVerifyUrl}
              title="Physiotherapy QR Pass"
              subtitle="Present this QR pass to the physiotherapist at visit or clinic counter so staff can mark your session Done."
            />

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setConfirmedResult(null)}
              >
                Book Another Session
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
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Physiotherapy' }]} />
        <div className="section-header">
          <span className="eyebrow-badge">
            <Activity size={15} aria-hidden="true" />
            Physiotherapy &amp; Rehab Care
          </span>
          <h1 className="page-title">
            Book <span className="text-accent">Physiotherapy Sessions</span>
          </h1>
          <p className="section-subtitle">
            Choose guided orthopedic, neuro, pain relief, or post-surgery physiotherapy at our
            Satanpur clinic or book a home visit within 15 km. Booked slots lock immediately.
          </p>
        </div>

        <AeoKeyFacts
          id="physiotherapy-facts"
          eyebrow="Physiotherapy & Home Visit Guide"
          question="How do I book an in-clinic or home physiotherapy session in Satanpur?"
          directAnswer="Pick the physiotherapy program you need below, choose In-Clinic Session (₹0 extra fee) or Home Physiotherapy Visit within 15 km of Satanpur (first 5 km FREE, then ₹20/km), reserve an open daily time slot, and confirm via Razorpay online or offline payment."
          facts={[
            { label: 'Visit Modes', value: 'In-Clinic Session (Free) or Home Visit (Satanpur <= 15 km)' },
            { label: 'Home Visit Charge', value: 'First 5 km FREE, then ₹20/km up to 15 km' },
            { label: 'Session Duration', value: '30 to 60 mins guided therapy per slot' },
            { label: 'Slot Protection', value: 'Single-patient slot lock with verified QR check-in' },
          ]}
          stepsHeading="How to Book Physiotherapy"
          steps={[
            { title: 'Select Rehab Program', detail: 'Compare orthopedic, posture, sports, and pain management sessions.' },
            { title: 'Choose Clinic or Home Visit', detail: 'Visit our Ward Number 01 clinic (₹0) or book Satanpur home therapy.' },
            { title: 'Lock Daily Time Slot', detail: 'Slots lock automatically once reserved so your therapist is dedicated to you.' },
            { title: 'Check In with QR Pass', detail: 'Present your PHY booking QR pass at clinic check-in or therapist home arrival.' },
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
            <h2 className="auth-card__title">Loading Physiotherapy Programs &amp; Daily Slots...</h2>
          </div>
        ) : services.length === 0 ? (
          <div className="card catalog-empty-card">
            <span className="icon-circle">
              <Activity size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">Physiotherapy Schedule Updating</h2>
            <p className="benefit-card__desc">
              Physiotherapy programs and daily therapy slots are currently being updated. Please check
              back shortly or book a doctor consultation or diagnostic test.
            </p>
            <div className="hero-cta-group">
              <AppLink to="/doctor-consultancy" className="btn btn--primary btn--sm">
                Book Doctor Consultancy
              </AppLink>
              <AppLink to="/lab-tests" className="btn btn--secondary btn--sm">
                Book Lab Tests
              </AppLink>
            </div>
          </div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main-col">
              <div className="catalog-category-strip" role="group" aria-label="Filter physiotherapy services">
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
                        />
                        <div>
                          <div className="tip-row-card__title">{item.name}</div>
                          <div className="tip-row-card__desc">
                            {item.therapistName} &bull; {item.sessionDuration}
                          </div>
                          {item.doctorName && (
                            <div className="benefit-card__desc">
                              Supervised by {item.doctorName}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="service-select-card__footer">
                        <span className="card-pill-tag">
                          {openCount} {openCount === 1 ? 'Open Slot' : 'Open Slots'}
                        </span>
                        <strong>₹{Number(item.priceInr).toFixed(0)}</strong>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedService && (
                <form className="card checkout-step-card" onSubmit={handlePhysioSubmit}>
                  <div className="checkout-step-head">
                    <span className="checkout-step-num">1</span>
                    <div>
                      <h2 className="auth-card__title">
                        Select Date &amp; Time Slot for {selectedService.name}
                      </h2>
                      <p className="benefit-card__desc">
                        Guidance: {selectedService.preparation}
                      </p>
                    </div>
                  </div>

                  {availableDates.length === 0 ? (
                    <div className="demo-notice">
                      No upcoming physiotherapy slots have been added for {selectedService.name} yet.
                    </div>
                  ) : (
                    <>
                      <div>
                        <span
                          className="field-label"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}
                        >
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
                        <span
                          className="field-label"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}
                        >
                          <Clock size={14} aria-hidden="true" />
                          Time Slots ({selectedDate}) &mdash; Booked slots are locked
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
                    <h2 className="auth-card__title">Therapy Visit Mode</h2>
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
                        <span className="card-pill-tag">FREE</span>
                      </div>
                      <div className="tip-row-card__title">In-Clinic Session</div>
                      <p className="benefit-card__desc">Satanpur Physiotherapy Desk</p>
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
                        <span className="card-pill-tag">
                          First {DELIVERY_CONFIG.freeDistanceKm} km FREE
                        </span>
                      </div>
                      <div className="tip-row-card__title">Home Physiotherapy Visit</div>
                      <p className="benefit-card__desc">
                        {DELIVERY_CONFIG.allowedVillage} only (max {DELIVERY_CONFIG.maxDistanceKm} km &bull; ₹
                        {DELIVERY_CONFIG.ratePerKmInr}/km after 5 km)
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
                    <span className="field-label">Pain Area / Mobility Notes (Optional)</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Knee stiffness, back pain, post-fracture mobility, etc."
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
                            {isHomeVisit ? 'Pay on Home Visit' : 'Pay at Clinic Desk'}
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
                        ? 'Confirming Session...'
                        : paymentMethod === 'razorpay'
                          ? `Pay ₹${grandTotal.toFixed(2)} & Book Session`
                          : `Confirm Physiotherapy (₹${grandTotal.toFixed(2)})`}
                    </span>
                  </button>
                </form>
              )}
            </div>

            <aside className="card account-sidebar checkout-summary-sidebar">
              <h2 className="auth-card__title">Physiotherapy Summary</h2>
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
                      <span className="benefit-card__desc">Session Fee</span>
                      <span>₹{Number(selectedService.priceInr).toFixed(2)}</span>
                    </div>
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">Home Visit Fee</span>
                      <span>{visitFee === 0 ? 'FREE' : `₹${visitFee.toFixed(2)}`}</span>
                    </div>
                    <div className="auth-row-between checkout-total-row">
                      <strong>Total Payable</strong>
                      <strong>₹{grandTotal.toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="benefit-card__desc">
                  Select a physiotherapy session to view pricing and slots.
                </p>
              )}
            </aside>
          </div>
        )}

        <div className="card service-seo-overview">
          <h2 className="auth-card__title">Physiotherapy &amp; Rehabilitation in Satanpur</h2>
          <p className="benefit-card__desc">
            Book orthopedic rehabilitation, neuro physiotherapy, posture recovery, and pain relief
            sessions at Medicsys Pharmacy in Satanpur, Samastipur. Choose free in-clinic sessions
            or doorstep home visits within 15 km of Satanpur (first 5 km FREE, then ₹20/km).
          </p>
          <div className="service-seo-overview__grid">
            <div>
              <h3 className="benefit-card__title">Satanpur Home Visits</h3>
              <p className="benefit-card__desc">
                Convenient home physiotherapy across Satanpur (up to 15 km radius: first 5 km FREE,
                then ₹20/km) or zero extra visit charge at our {companyInfo.streetAddress} clinic.
              </p>
            </div>
            <div>
              <h3 className="benefit-card__title">Dedicated One-on-One Slots</h3>
              <p className="benefit-card__desc">
                Daily morning and evening sessions lock automatically once booked so patients get
                unrushed therapeutic attention without overlap.
              </p>
            </div>
            <div>
              <h3 className="benefit-card__title">Transparent Billing &amp; QR Check-In</h3>
              <p className="benefit-card__desc">
                Server-verified session pricing, instant confirmation, digital PDF receipts, and a
                verifiable QR pass checked by our therapy staff.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
