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
import { companyInfo } from '../data/siteData';
import { AppLink } from '../router/RouterContext';
import { openRazorpayCheckout } from '../services/razorpayCheckout';
import {
  createConsultationRazorpayOrder,
  fetchConsultationsCatalog,
  submitConsultationBooking,
} from '../services/servicesApi';
import { theme } from '../theme/theme';
import { trackEvent } from '../utils/analytics';

/**
 * Doctor Consultancy Booking Page (`/doctor-consultancy`).
 * Shows Admin-added Doctors, daily available time slots (blocking already-booked slots),
 * patient details, Razorpay online payment / Clinic pay, PDF invoice notification, and QR pass.
 */
export function DoctorConsultancyPage({
  currentUser,
  initialDoctors = null,
  initialSlots = null,
  onDoctorsLoaded = null,
}) {
  const hasInitial = Array.isArray(initialDoctors);
  const [loading, setLoading] = useState(() => !hasInitial);
  const [doctors, setDoctors] = useState(() => (hasInitial ? initialDoctors : []));
  const [slots, setSlots] = useState(() => (Array.isArray(initialSlots) ? initialSlots : []));
  const [paymentConfig, setPaymentConfig] = useState(null);
  const [selectedSpecialty, setSelectedSpecialty] = useState('All');

  const [selectedDoctorId, setSelectedDoctorId] = useState(() =>
    hasInitial && initialDoctors[0] ? initialDoctors[0].id : ''
  );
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

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetchConsultationsCatalog();
      const loadedDoctors = Array.isArray(res?.doctors) ? res.doctors : [];
      const loadedSlots = Array.isArray(res?.slots) ? res.slots : [];
      setDoctors(loadedDoctors);
      setSlots(loadedSlots);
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
      if (!silent) setErrorMsg(err.message || 'Unable to load available doctors.');
    } finally {
      setLoading(false);
    }
  }, [onDoctorsLoaded]);

  useEffect(() => {
    loadData({ silent: hasInitial });
  }, [loadData, hasInitial]);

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
      setErrorMsg('Please select a doctor and an available time slot.');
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
        await loadData();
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
        setErrorMsg('Payment was cancelled. The selected time slot was not booked.');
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
      await loadData();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to confirm your doctor booking.');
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
              Appointment Confirmed
            </span>
            <h1 className="page-title">
              Consultation Booked, <span className="text-accent">{b.patientName}</span>
            </h1>
            <p className="section-subtitle">
              Your appointment <strong>{b.bookingNumber}</strong> with{' '}
              <strong>{b.doctorName}</strong> ({b.doctorSpecialty}) is confirmed for{' '}
              <strong>
                {b.slotDate} &bull; {b.slotTime}
              </strong>
              . This time slot is now exclusively reserved for you.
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
                <span className="benefit-card__desc">Consultation Mode</span>
                <strong>{b.consultationMode === 'online' ? 'Phone / Video Call' : 'In-Clinic (Satanpur)'}</strong>
              </div>
              <div className="auth-row-between">
                <span className="benefit-card__desc">Payment Status</span>
                <strong>
                  {b.paymentMethod === 'razorpay' ? `Razorpay (${b.paymentReference})` : 'Pay at Clinic'} &bull;{' '}
                  {b.paymentStatus.toUpperCase()}
                </strong>
              </div>
              <div className="auth-row-between checkout-total-row">
                <strong>Consultation Fee</strong>
                <strong>₹{Number(b.feeInr).toFixed(2)}</strong>
              </div>
            </div>

            <QrPassCard
              kind="doctor"
              refNumber={b.bookingNumber}
              customerName={b.patientName}
              qrToken={b.qrToken}
              qrVerifyUrl={b.qrVerifyUrl}
              title="Consultation QR Pass"
              subtitle="Present this QR pass at your consultation so staff can scan & mark it Done."
            />

            <div className="hero-cta-group">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setConfirmedResult(null)}
              >
                Book Another Appointment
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
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Doctor Consultancy' }]} />
        <div className="section-header">
          <span className="eyebrow-badge">
            <Stethoscope size={15} aria-hidden="true" />
            Doctor Consultancy
          </span>
          <h1 className="page-title">
            Book a <span className="text-accent">Doctor Consultation</span>
          </h1>
          <p className="section-subtitle">
            Choose a verified specialist, pick an open daily time slot, and pay securely online.
            Once a slot is booked by a patient, it is automatically locked.
          </p>
        </div>

        <AeoKeyFacts
          id="consult-booking-facts"
          eyebrow="Clinic & Online Appointments"
          question="How do I book a doctor consultation in Satanpur or online?"
          directAnswer={`Choose an active doctor on this page, pick Clinic Visit (${companyInfo.streetAddress}) or Online Phone/Video consultation, reserve an open time slot (single-patient slot lock prevents double booking), and confirm using Razorpay UPI/card or Offline payment at the pharmacy clinic counter.`}
          facts={[
            { label: 'Consultation Modes', value: 'In-Clinic Visit (Satanpur) or Online Phone/Video' },
            { label: 'Slot Reservation', value: 'Atomic single-patient slot lock per date and time' },
            { label: 'Payment Options', value: 'Razorpay Online or Offline Cash/UPI at Clinic' },
            { label: 'Clinic Hours', value: `${companyInfo.streetAddress} (8 AM – 10 PM daily)` },
          ]}
          stepsHeading="How to Reserve Your Consultation Slot"
          steps={[
            { title: 'Select Your Specialist', detail: 'Filter by specialty and check listed fee and consultation modes.' },
            { title: 'Pick Date & Open Slot', detail: 'Available slots lock immediately upon confirmation to avoid queues.' },
            { title: 'Choose Visit Mode', detail: 'Book in-clinic visit at Satanpur or remote video/phone checkup.' },
            { title: 'Complete Booking & Save QR', detail: 'Show your confirmation reference or QR code at check-in.' },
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
            <h2 className="auth-card__title">Loading Specialists &amp; Daily Schedules...</h2>
          </div>
        ) : doctors.length === 0 ? (
          <div className="card catalog-empty-card">
            <span className="icon-circle">
              <Stethoscope size={22} aria-hidden="true" />
            </span>
            <h2 className="auth-card__title">Doctor Schedules Updating</h2>
            <p className="benefit-card__desc">
              Consultation schedules are currently being updated. Please check back shortly or
              upload an existing doctor prescription for pharmacy fulfillment.
            </p>
            <div className="hero-cta-group">
              <AppLink to="/prescription-medicines" className="btn btn--primary btn--sm">
                Upload Prescription (Rx)
              </AppLink>
              <AppLink to="/" className="btn btn--secondary btn--sm">
                Back to Homepage
              </AppLink>
            </div>
          </div>
        ) : (
          <div className="checkout-layout">
            <div className="checkout-main-col">
              <div className="catalog-category-strip" role="group" aria-label="Filter doctors by specialty">
                {specialties.map((spec) => (
                  <button
                    key={spec}
                    type="button"
                    className={`policy-pill-link catalog-strip-pill ${
                      selectedSpecialty === spec ? 'policy-pill-link--active' : ''
                    }`}
                    onClick={() => setSelectedSpecialty(spec)}
                  >
                    {spec}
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
                        />
                        <div>
                          <div className="tip-row-card__title">{doc.fullName}</div>
                          <div className="tip-row-card__desc">
                            {doc.specialty} &bull; {doc.qualification}
                          </div>
                          {doc.experienceYears > 0 && (
                            <div className="benefit-card__desc">
                              {doc.experienceYears}+ yrs experience
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="service-select-card__footer">
                        <span className="card-pill-tag">
                          {openCount} {openCount === 1 ? 'Open Slot' : 'Open Slots'}
                        </span>
                        <strong>₹{Number(doc.consultationFeeInr).toFixed(0)}</strong>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedDoctor && (
                <form className="card checkout-step-card" onSubmit={handleBookingSubmit}>
                  <div className="checkout-step-head">
                    <span className="checkout-step-num">1</span>
                    <div>
                      <h2 className="auth-card__title">
                        Select Date &amp; Time Slot for {selectedDoctor.fullName}
                      </h2>
                      {selectedDoctor.bio && (
                        <p className="benefit-card__desc">{selectedDoctor.bio}</p>
                      )}
                    </div>
                  </div>

                  {availableDates.length === 0 ? (
                    <div className="demo-notice">
                      No upcoming consultation slots have been published for {selectedDoctor.fullName}{' '}
                      yet. Please check back later or pick another doctor.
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
                    <h2 className="auth-card__title">Patient Details &amp; Mode</h2>
                  </div>

                  <div className="checkout-option-grid">
                    <button
                      type="button"
                      className={`checkout-option-card ${
                        consultationMode === 'clinic' ? 'checkout-option-card--active' : ''
                      }`}
                      onClick={() => setConsultationMode('clinic')}
                    >
                      <div className="tip-row-card__title">In-Clinic Consultation</div>
                      <p className="benefit-card__desc">Medicsys Pharmacy Clinic, Satanpur</p>
                    </button>
                    <button
                      type="button"
                      className={`checkout-option-card ${
                        consultationMode === 'online' ? 'checkout-option-card--active' : ''
                      }`}
                      onClick={() => setConsultationMode('online')}
                    >
                      <div className="tip-row-card__title">Phone / Video Consultation</div>
                      <p className="benefit-card__desc">Doctor calls at your booked slot time</p>
                    </button>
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
                        placeholder="e.g. 34"
                        value={patientAge}
                        onChange={(e) => setPatientAge(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="field-group">
                    <span className="field-label">Symptoms / Notes (Optional)</span>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Brief symptoms or reason for consultation"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </label>

                  <div className="checkout-step-head">
                    <span className="checkout-step-num">3</span>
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
                          <div className="tip-row-card__title">Pay at Clinic</div>
                          <div className="tip-row-card__desc">Cash or UPI at counter</div>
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
                        ? 'Processing Booking...'
                        : paymentMethod === 'razorpay'
                          ? `Pay ₹${Number(selectedDoctor.consultationFeeInr).toFixed(2)} & Book Slot`
                          : `Confirm Booking (₹${Number(selectedDoctor.consultationFeeInr).toFixed(2)})`}
                    </span>
                  </button>
                </form>
              )}
            </div>

            <aside className="card account-sidebar checkout-summary-sidebar">
              <h2 className="auth-card__title">Appointment Summary</h2>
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
                      <span className="benefit-card__desc">Selected Date</span>
                      <strong>{selectedDate || 'Pick a date'}</strong>
                    </div>
                    <div className="auth-row-between">
                      <span className="benefit-card__desc">Time Slot</span>
                      <strong>
                        {slotsForDate.find((s) => s.id === selectedSlotId)?.slotTime || 'Pick a slot'}
                      </strong>
                    </div>
                    <div className="auth-row-between checkout-total-row">
                      <strong>Consultation Fee</strong>
                      <strong>₹{Number(selectedDoctor.consultationFeeInr).toFixed(2)}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <p className="benefit-card__desc">Select a doctor to see fee and schedule summary.</p>
              )}
            </aside>
          </div>
        )}

        <div className="card service-seo-overview">
          <h2 className="auth-card__title">Doctor Consultation Services in Satanpur, Samastipur</h2>
          <p className="benefit-card__desc">
            Book verified general physicians and specialist consultations at Medicsys Pharmacy (
            {companyInfo.address}) or connect remotely via phone or video call daily between 8:00 AM
            and 10:00 PM.
          </p>
          <div className="service-seo-overview__grid">
            <div>
              <h3 className="benefit-card__title">Clinic &amp; Online Modes</h3>
              <p className="benefit-card__desc">
                Choose in-person clinic checkups at our Satanpur center or remote phone/video
                consultations for follow-ups and routine medical guidance.
              </p>
            </div>
            <div>
              <h3 className="benefit-card__title">Single-Patient Slot Locking</h3>
              <p className="benefit-card__desc">
                Each appointment slot is locked immediately upon confirmation so your reserved
                consultation window cannot be double-booked.
              </p>
            </div>
            <div>
              <h3 className="benefit-card__title">QR Pass &amp; Digital Invoice</h3>
              <p className="benefit-card__desc">
                Pay online or at the clinic and receive an instant verification QR pass for fast
                clinic check-in and seamless pharmacy prescription fulfillment.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
