/**
 * Doctor Consultancy, Lab Tests, Daily Slot Booking, Razorpay Verification,
 * and QR Delivery / Appointment Completion APIs:
 * - `GET  /api/consultations`
 * - `POST /api/consultations/razorpay/order`
 * - `POST /api/consultations/book`
 * - `GET  /api/lab-tests`
 * - `POST /api/lab-tests/razorpay/order`
 * - `POST /api/lab-tests/book`
 * - `POST /api/prescriptions`
 * - `GET  /api/prescriptions/my`
 * - `GET  /api/prescriptions/:id/image`
 * - `GET  /api/qr/deliveries`
 * - `POST /api/qr/lookup`
 * - `POST /api/qr/complete`
 */

import { calculateDeliveryFeeInr, CATALOG_PAGE_SIZE, DELIVERY_CONFIG, MAX_CATALOG_PAGE_SIZE } from '../../src/data/catalogDefaults.js';
import {
  cachedPublicJsonResponse,
  invalidateServicesCaches,
  parsePaginationParams,
  sanitizePostgrestSearchTerm,
  withSingleflightCache,
} from '../lib/queryCache.js';
import {
  checkRateLimit,
  claimRedeemedPayment,
  ensureSchema,
  releaseRedeemedPayment,
  resolveDatabase,
} from '../lib/db.js';
import {
  errorResponse,
  getClientIp,
  jsonResponse,
  parseJsonBody,
  verifySameOriginMutation,
} from '../lib/http.js';
import { sendPaymentInvoiceEmail } from '../lib/mailjet.js';
import {
  buildQrScanUrl,
  createQrVerificationToken,
  normalizeQrStage,
  resolvePublicOrigin,
  verifyQrVerificationToken,
} from '../lib/qr.js';
import {
  createCheckoutIntegrityToken,
  createRazorpayOrder,
  fetchRazorpayOrder,
  getRazorpayUnconfiguredMessage,
  resolveRazorpayConfig,
  verifyCheckoutIntegrityToken,
  verifyRazorpayPaymentSignature,
} from '../lib/razorpay.js';
import {
  buildPrivateImageHeaders,
  deleteImageFromSupabaseBucket,
  fetchObjectFromSupabaseBucket,
  isMissingColumnError,
  isMissingRelationError,
  resolveDeliveryStaffAccess,
  resolveSupabaseConfig,
  serializeDoctorRow,
  serializeDoctorSlotRow,
  serializeLabSlotRow,
  serializeLabTestRow,
  serializePhysioServiceRow,
  serializePhysioSlotRow,
  serializePrescriptionRow,
  serializeVaccinationServiceRow,
  serializeVaccinationSlotRow,
  SUPABASE_CATALOG_BUCKET,
  SUPABASE_PRESCRIPTIONS_BUCKET,
  supabasePagedRestRequest,
  supabaseRestRequest,
  uploadImageToSupabaseBucket,
} from '../lib/supabase.js';
import { isValidEmail, normalizeEmail, normalizeFullName, normalizePhone } from '../lib/validation.js';
import { getActiveAdminSession } from './admin.js';
import { getActiveSession } from './auth.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INTERNAL_VENDOR_REGEX = /\b(?:supabase|postgres|mailjet|turnstile|wrangler|d1)\b/i;

function sanitizePublicError(err, fallback) {
  const msg = typeof err?.message === 'string' ? err.message.trim() : '';
  if (!msg || INTERNAL_VENDOR_REGEX.test(msg)) {
    return fallback;
  }
  return msg;
}

function generateBookingNumber(prefix) {
  return `${prefix}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
    .randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
}

function getTodayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function requireSupabaseWriteOrError(env) {
  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasWriteAccess) {
    return {
      ok: false,
      response: errorResponse(
        'Booking service storage is not configured on the server yet.',
        503
      ),
    };
  }
  return { ok: true, cfg };
}

function validatePatientDetails(payload) {
  const cleanName = normalizeFullName(payload.patientName);
  const cleanPhone = normalizePhone(payload.patientPhone);
  const cleanEmail = payload.patientEmail ? normalizeEmail(payload.patientEmail) : '';

  if (cleanName.length < 2 || cleanName.length > 100) {
    return { ok: false, response: errorResponse('Please enter patient full name (2 to 100 characters).', 400) };
  }
  if (!cleanPhone) {
    return { ok: false, response: errorResponse('Please enter a valid 10-digit Indian mobile number.', 400) };
  }
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    return { ok: false, response: errorResponse('Please enter a valid email address or leave it blank.', 400) };
  }

  let parsedAge = null;
  if (payload.patientAge !== undefined && payload.patientAge !== null && String(payload.patientAge).trim() !== '') {
    const n = Number.parseInt(String(payload.patientAge), 10);
    if (!Number.isInteger(n) || n < 0 || n > 120) {
      return { ok: false, response: errorResponse('Patient age must be between 0 and 120.', 400) };
    }
    parsedAge = n;
  }

  return {
    ok: true,
    cleanName,
    cleanPhone,
    cleanEmail,
    parsedAge,
    cleanNotes: typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 300) : '',
  };
}

/**
 * Shared Razorpay order initiator for Doctor Consultancy and Lab Test bookings.
 */
async function initiateBookingRazorpayOrder({
  amountInr,
  prefix,
  notes,
  request,
  env,
}) {
  const rzp = resolveRazorpayConfig(env);
  if (!rzp.configured) {
    return errorResponse(getRazorpayUnconfiguredMessage(rzp, 'Pay at Store / Clinic'), 503);
  }

  const bookingNumber = generateBookingNumber(prefix);
  const amountPaise = Math.round(Number(amountInr) * 100);

  let rzpOrder;
  try {
    rzpOrder = await createRazorpayOrder({
      keyId: rzp.keyId,
      keySecret: rzp.keySecret,
      amountPaise,
      currency: 'INR',
      receipt: bookingNumber,
      notes,
      request,
      env,
    });
  } catch (err) {
    return errorResponse(err.message || 'Unable to initiate Razorpay payment.', err.status || 502);
  }

  const tokenSecret = String(env?.AUTH_SESSION_SECRET || '').trim() || rzp.keySecret;
  const checkoutToken = await createCheckoutIntegrityToken({
    razorpayOrderId: rzpOrder.id,
    amountPaise,
    orderNumber: bookingNumber,
    secret: tokenSecret,
  });

  return jsonResponse(
    {
      ok: true,
      keyId: rzp.keyId,
      mode: rzp.mode,
      razorpayOrderId: rzpOrder.id,
      amount: Number(rzpOrder.amount ?? amountPaise),
      currency: rzpOrder.currency || 'INR',
      bookingNumber,
      checkoutToken,
      totalInr: Number(amountInr),
    },
    201
  );
}

/**
 * Shared Razorpay signature + amount verification for bookings.
 */
async function verifyBookingPayment({
  paymentMethod,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  checkoutToken,
  expectedAmountInr,
  defaultBookingNumber,
  request,
  env,
}) {
  if (paymentMethod !== 'razorpay' && paymentMethod !== 'offline') {
    return {
      ok: false,
      response: errorResponse('Please select either Razorpay Online Payment or Offline payment.', 400),
    };
  }

  if (paymentMethod === 'offline') {
    return {
      ok: true,
      bookingNumber: defaultBookingNumber,
      paymentStatus: 'pending',
      paymentReference: 'OFFLINE-PAY',
      verifiedRazorpayOrderId: '',
    };
  }

  const rzp = resolveRazorpayConfig(env);
  if (!rzp.configured) {
    return {
      ok: false,
      response: errorResponse(getRazorpayUnconfiguredMessage(rzp, 'Offline payment'), 503),
    };
  }

  const cleanOrderId = typeof razorpayOrderId === 'string' ? razorpayOrderId.trim() : '';
  const cleanPaymentId = typeof razorpayPaymentId === 'string' ? razorpayPaymentId.trim() : '';
  const cleanSignature = typeof razorpaySignature === 'string' ? razorpaySignature.trim() : '';

  if (!cleanOrderId || !cleanPaymentId || !cleanSignature) {
    return {
      ok: false,
      response: errorResponse('Please complete the Razorpay payment before confirming your booking.', 400),
    };
  }

  const sigValid = await verifyRazorpayPaymentSignature({
    orderId: cleanOrderId,
    paymentId: cleanPaymentId,
    signature: cleanSignature,
    keySecret: rzp.keySecret,
  });
  if (!sigValid) {
    return {
      ok: false,
      response: errorResponse('Razorpay payment signature verification failed.', 400),
    };
  }

  const amountPaise = Math.round(Number(expectedAmountInr) * 100);
  let bookingNumber = defaultBookingNumber;

  if (typeof checkoutToken === 'string' && checkoutToken.trim()) {
    const tokenSecret = String(env?.AUTH_SESSION_SECRET || '').trim() || rzp.keySecret;
    const tokenCheck = await verifyCheckoutIntegrityToken({
      token: checkoutToken,
      razorpayOrderId: cleanOrderId,
      amountPaise,
      secret: tokenSecret,
    });
    if (!tokenCheck.ok) {
      return { ok: false, response: errorResponse(tokenCheck.error, 400) };
    }
    bookingNumber = tokenCheck.orderNumber;
  } else {
    let rzpOrder;
    try {
      rzpOrder = await fetchRazorpayOrder({
        keyId: rzp.keyId,
        keySecret: rzp.keySecret,
        razorpayOrderId: cleanOrderId,
        request,
        env,
      });
    } catch (err) {
      return {
        ok: false,
        response: errorResponse(err.message || 'Unable to verify Razorpay order amount.', err.status || 502),
      };
    }

    if (
      Number(rzpOrder.amount) !== amountPaise ||
      String(rzpOrder.currency || '').toUpperCase() !== 'INR'
    ) {
      return {
        ok: false,
        response: errorResponse('Razorpay order amount does not match booking fee.', 400),
      };
    }
    if (rzpOrder.receipt && /^[A-Za-z0-9-]+$/.test(String(rzpOrder.receipt))) {
      bookingNumber = String(rzpOrder.receipt);
    }
  }

  const dbCheck = resolveDatabase(env);
  let releaseIfNeeded = null;
  if (dbCheck.ok) {
    const claim = await claimRedeemedPayment(dbCheck.db, {
      paymentId: cleanPaymentId,
      razorpayOrderId: cleanOrderId,
      entityType: 'booking',
      referenceNumber: bookingNumber,
      amountPaise,
    });
    if (!claim.ok) {
      return {
        ok: false,
        response: errorResponse(claim.error, 409),
      };
    }
    releaseIfNeeded = async () => releaseRedeemedPayment(dbCheck.db, cleanPaymentId);
  }

  return {
    ok: true,
    bookingNumber,
    paymentStatus: 'paid',
    paymentReference: cleanPaymentId,
    verifiedRazorpayOrderId: cleanOrderId,
    releaseIfNeeded,
  };
}

async function fetchDoctorMapSubset(cfg, doctorIds = []) {
  const uniqueIds = [...new Set(doctorIds.filter((id) => typeof id === 'string' && UUID_REGEX.test(id)))];
  if (uniqueIds.length === 0) return { doctors: [], doctorMap: new Map() };
  const doctorRows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.readKey,
    path: `doctors?select=id,full_name,slug,specialty,qualification,service_scope,is_active&id=in.(${uniqueIds.join(',')})&is_active=eq.true&limit=${uniqueIds.length}`,
  }).catch(() => []);
  const doctors = (Array.isArray(doctorRows) ? doctorRows : []).map(serializeDoctorRow);
  return { doctors, doctorMap: new Map(doctors.map((d) => [d.id, d])) };
}

async function handleGetConsultations(env, request = null, url = null) {
  const cfg = resolveSupabaseConfig(env);
  const rzp = resolveRazorpayConfig(env);
  const basePayment = {
    razorpayConfigured: rzp.configured,
    razorpayMode: rzp.mode,
  };
  const params = url?.searchParams || null;
  const { limit, offset } = parsePaginationParams(params, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: MAX_CATALOG_PAGE_SIZE,
  });
  const specialty = sanitizePostgrestSearchTerm(params?.get('specialty') || '');
  const slotsFor = String(params?.get('slotsFor') || '').trim();
  const useCache = params?.get('cache') === '1';

  if (!cfg.hasReadAccess) {
    return jsonResponse({
      ok: true,
      tablesReady: false,
      paymentConfig: basePayment,
      doctors: [],
      slots: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
    });
  }

  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'services',
    key: `consultations:${cfg.url}:${offset}:${limit}:${specialty.toLowerCase()}:${slotsFor}`,
    ttlMs: useCache ? 30_000 : 0,
    shouldCache: (res) => Boolean(res && res.ok && res.tablesReady),
    loader: async () => {
      try {
        const today = getTodayIsoDate();
        const docFilters = ['is_active=eq.true'];
        if (specialty && specialty.toLowerCase() !== 'all') {
          docFilters.push(`specialty=eq.${encodeURIComponent(specialty)}`);
        }
        const docPage = await supabasePagedRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: `doctors?select=id,full_name,slug,specialty,qualification,experience_years,consultation_fee_inr,service_scope,bio,image_url,image_path,is_active,created_at&${docFilters.join('&')}&order=created_at.asc&limit=${limit}&offset=${offset}`,
        });

        const doctors = docPage.rows
          .map(serializeDoctorRow)
          .filter((d) => d.serviceScope === 'consultation' || d.serviceScope === 'both');

        let slots = [];
        const targetIds = UUID_REGEX.test(slotsFor)
          ? [slotsFor]
          : doctors.map((d) => d.id).filter((id) => UUID_REGEX.test(id));
        if (targetIds.length > 0) {
          const slotRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: `doctor_slots?select=id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&doctor_id=in.(${targetIds.join(',')})&slot_date=gte.${encodeURIComponent(
              today
            )}&order=slot_date.asc,slot_time.asc&limit=100`,
          }).catch(() => []);
          slots = (Array.isArray(slotRows) ? slotRows : []).map(serializeDoctorSlotRow);
        }

        const total = docPage.hasExactCount ? docPage.total : offset + doctors.length;
        const hasMore = docPage.hasExactCount ? offset + docPage.rows.length < total : docPage.rows.length >= limit;

        return {
          ok: true,
          tablesReady: true,
          paymentConfig: basePayment,
          doctors,
          slots,
          total,
          offset,
          limit,
          hasMore,
        };
      } catch (err) {
        if (isMissingRelationError(err)) {
          return {
            ok: true,
            tablesReady: false,
            paymentConfig: basePayment,
            doctors: [],
            slots: [],
            total: 0,
            offset,
            limit,
            hasMore: false,
          };
        }
        return { errorStatus: 502, errorMsg: sanitizePublicError(err, 'Unable to load doctor consultations.') };
      }
    },
  });

  if (value.errorStatus) {
    return errorResponse(value.errorMsg, value.errorStatus);
  }
  if (useCache && value.tablesReady) {
    return cachedPublicJsonResponse(request, value, {
      maxAgeSeconds: 30,
      staleWhileRevalidateSeconds: 120,
      cacheStatus,
    });
  }
  return jsonResponse(value);
}

async function validateConsultationBookingInput(payload, env) {
  const writeCheck = requireSupabaseWriteOrError(env);
  if (!writeCheck.ok) return writeCheck;
  const { cfg } = writeCheck;

  const doctorId = typeof payload.doctorId === 'string' ? payload.doctorId.trim() : '';
  const slotId = typeof payload.slotId === 'string' ? payload.slotId.trim() : '';
  const consultationMode = payload.consultationMode === 'online' ? 'online' : 'clinic';

  if (!UUID_REGEX.test(doctorId) || !UUID_REGEX.test(slotId)) {
    return {
      ok: false,
      response: errorResponse('Please select a valid doctor and available time slot.', 400),
    };
  }

  const patient = validatePatientDetails(payload);
  if (!patient.ok) return patient;

  let doctorRows;
  let slotRows;
  try {
    [doctorRows, slotRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `doctors?id=eq.${encodeURIComponent(doctorId)}&is_active=eq.true&limit=1`,
      }),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `doctor_slots?id=eq.${encodeURIComponent(slotId)}&doctor_id=eq.${encodeURIComponent(
          doctorId
        )}&limit=1`,
      }),
    ]);
  } catch (err) {
    return {
      ok: false,
      response: errorResponse(
        isMissingRelationError(err)
          ? 'Doctor consultation schedule is not initialized yet.'
          : sanitizePublicError(err, 'Unable to verify doctor availability.'),
        isMissingRelationError(err) ? 503 : 502
      ),
    };
  }

  const doctorRow = Array.isArray(doctorRows) ? doctorRows[0] : null;
  if (!doctorRow) {
    return { ok: false, response: errorResponse('Selected doctor is unavailable.', 404) };
  }

  const slotRow = Array.isArray(slotRows) ? slotRows[0] : null;
  if (!slotRow) {
    return { ok: false, response: errorResponse('Selected time slot does not exist.', 404) };
  }
  if (slotRow.is_booked) {
    return {
      ok: false,
      response: errorResponse(
        'This time slot is already booked by another patient. Please select a different slot.',
        409
      ),
    };
  }

  return {
    ok: true,
    cfg,
    doctor: serializeDoctorRow(doctorRow),
    slot: serializeDoctorSlotRow(slotRow),
    consultationMode,
    patient,
  };
}

async function handleConsultationRazorpayOrder(request, env) {
  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const check = await validateConsultationBookingInput(parsed.data, env);
  if (!check.ok) return check.response;

  return initiateBookingRazorpayOrder({
    amountInr: check.doctor.consultationFeeInr,
    prefix: 'DOC',
    notes: {
      service: 'Doctor Consultancy',
      doctor: check.doctor.fullName,
      slot_date: check.slot.slotDate,
      slot_time: check.slot.slotTime,
      patient_phone: check.patient.cleanPhone,
    },
    request,
    env,
  });
}

async function handleBookConsultation(request, env) {
  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const check = await validateConsultationBookingInput(parsed.data, env);
  if (!check.ok) return check.response;

  const { cfg, doctor, slot, consultationMode, patient } = check;
  const paymentCheck = await verifyBookingPayment({
    paymentMethod: parsed.data.paymentMethod,
    razorpayOrderId: parsed.data.razorpayOrderId,
    razorpayPaymentId: parsed.data.razorpayPaymentId,
    razorpaySignature: parsed.data.razorpaySignature,
    checkoutToken: parsed.data.checkoutToken,
    expectedAmountInr: doctor.consultationFeeInr,
    defaultBookingNumber: generateBookingNumber('DOC'),
    request,
    env,
  });
  if (!paymentCheck.ok) return paymentCheck.response;

  const nowIso = new Date().toISOString();
  // Atomic single-booking slot lock: only succeeds if is_booked is still false
  let claimedSlots;
  try {
    claimedSlots = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `doctor_slots?id=eq.${encodeURIComponent(slot.id)}&doctor_id=eq.${encodeURIComponent(
        doctor.id
      )}&is_booked=eq.false`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        is_booked: true,
        booked_at: nowIso,
      },
    });
  } catch (err) {
    await paymentCheck.releaseIfNeeded?.();
    return errorResponse(sanitizePublicError(err, 'Unable to reserve selected time slot.'), 502);
  }

  if (!Array.isArray(claimedSlots) || claimedSlots.length === 0) {
    await paymentCheck.releaseIfNeeded?.();
    return errorResponse(
      'This time slot was just booked by another patient. Please select another available time slot.',
      409
    );
  }

  const bookingNumber = paymentCheck.bookingNumber;
  const qrToken = await createQrVerificationToken({
    kind: 'doctor',
    refNumber: bookingNumber,
    customerName: patient.cleanName,
    env,
  });
  const qrVerifyUrl = buildQrScanUrl({
    origin: resolvePublicOrigin(request),
    kind: 'doctor',
    refNumber: bookingNumber,
    customerName: patient.cleanName,
    token: qrToken,
  });

  let createdBooking;
  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'doctor_bookings',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        booking_number: bookingNumber,
        doctor_id: doctor.id,
        slot_id: slot.id,
        patient_name: patient.cleanName,
        patient_phone: patient.cleanPhone,
        patient_email: patient.cleanEmail,
        patient_age: patient.parsedAge,
        consultation_mode: consultationMode,
        notes: patient.cleanNotes,
        fee_inr: doctor.consultationFeeInr,
        payment_method: parsed.data.paymentMethod,
        payment_status: paymentCheck.paymentStatus,
        payment_reference: paymentCheck.paymentReference,
        razorpay_order_id: paymentCheck.verifiedRazorpayOrderId,
        qr_token: qrToken,
        booking_status: 'confirmed',
      },
    });
    createdBooking = Array.isArray(inserted) ? inserted[0] : inserted;
  } catch (err) {
    // Roll back slot lock and payment redemption if booking insertion failed
    await paymentCheck.releaseIfNeeded?.();
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `doctor_slots?id=eq.${encodeURIComponent(slot.id)}`,
      method: 'PATCH',
      body: { is_booked: false, booked_at: null },
    }).catch(() => {});
    const status = err.code === '23505' ? 409 : 502;
    return errorResponse(
      err.code === '23505'
        ? 'This time slot was just booked by another patient.'
        : sanitizePublicError(err, 'Unable to confirm doctor consultation.'),
      status
    );
  }

  let emailNotification = { attempted: false, sent: false };
  if (parsed.data.paymentMethod === 'razorpay' && patient.cleanEmail) {
    const mailRes = await sendPaymentInvoiceEmail({
      toEmail: patient.cleanEmail,
      toName: patient.cleanName,
      customerPhone: patient.cleanPhone,
      invoiceType: 'Doctor Consultancy',
      referenceNumber: bookingNumber,
      razorpayPaymentId: paymentCheck.paymentReference,
      razorpayOrderId: paymentCheck.verifiedRazorpayOrderId,
      items: [
        {
          name: `Doctor Consultation — ${doctor.fullName}`,
          subtitle: `${doctor.specialty} (${doctor.qualification}) • ${slot.slotDate} at ${slot.slotTime}`,
          quantity: 1,
          unitPriceInr: doctor.consultationFeeInr,
          lineTotalInr: doctor.consultationFeeInr,
        },
      ],
      subtotalInr: doctor.consultationFeeInr,
      extraFeeLabel: consultationMode === 'online' ? 'Video / Phone Consultation' : 'In-Clinic Visit',
      extraFeeInr: 0,
      totalInr: doctor.consultationFeeInr,
      fulfillmentSummary: `${doctor.fullName} (${doctor.specialty}) on ${slot.slotDate} • ${slot.slotTime}`,
      qrVerifyUrl,
      qrToken,
      createdAt: nowIso,
      env,
    });
    emailNotification = mailRes.ok
      ? { attempted: true, sent: true, fromEmail: mailRes.fromEmail, filename: mailRes.filename }
      : { attempted: true, sent: false, error: mailRes.error };
  }

  return jsonResponse(
    {
      ok: true,
      emailNotification,
      booking: {
        id: createdBooking?.id || '',
        bookingNumber,
        doctorId: doctor.id,
        doctorName: doctor.fullName,
        doctorSpecialty: doctor.specialty,
        slotId: slot.id,
        slotDate: slot.slotDate,
        slotTime: slot.slotTime,
        patientName: patient.cleanName,
        patientPhone: patient.cleanPhone,
        patientEmail: patient.cleanEmail,
        consultationMode,
        feeInr: doctor.consultationFeeInr,
        paymentMethod: parsed.data.paymentMethod,
        paymentStatus: paymentCheck.paymentStatus,
        paymentReference: paymentCheck.paymentReference,
        razorpayOrderId: paymentCheck.verifiedRazorpayOrderId,
        bookingStatus: 'confirmed',
        qrToken,
        qrVerifyUrl,
        createdAt: createdBooking?.created_at || nowIso,
      },
    },
    201
  );
}

async function handleGetLabTests(env, request = null, url = null) {
  const cfg = resolveSupabaseConfig(env);
  const rzp = resolveRazorpayConfig(env);
  const basePayment = {
    razorpayConfigured: rzp.configured,
    razorpayMode: rzp.mode,
  };
  const params = url?.searchParams || null;
  const { limit, offset } = parsePaginationParams(params, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: MAX_CATALOG_PAGE_SIZE,
  });
  const category = sanitizePostgrestSearchTerm(params?.get('category') || '');
  const slotsFor = String(params?.get('slotsFor') || '').trim();
  const useCache = params?.get('cache') === '1';

  if (!cfg.hasReadAccess) {
    return jsonResponse({
      ok: true,
      tablesReady: false,
      deliveryConfig: DELIVERY_CONFIG,
      paymentConfig: basePayment,
      labTests: [],
      slots: [],
      doctors: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
    });
  }

  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'services',
    key: `lab-tests:${cfg.url}:${offset}:${limit}:${category.toLowerCase()}:${slotsFor}`,
    ttlMs: useCache ? 30_000 : 0,
    shouldCache: (res) => Boolean(res && res.ok && res.tablesReady),
    loader: async () => {
      try {
        const today = getTodayIsoDate();
        const filters = ['is_active=eq.true'];
        if (category && category.toLowerCase() !== 'all') {
          filters.push(`category=eq.${encodeURIComponent(category)}`);
        }
        const testPage = await supabasePagedRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: `lab_tests?select=id,doctor_id,name,slug,category,sample_type,price_inr,mrp_inr,report_time,preparation,description,image_url,image_path,is_active,created_at&${filters.join('&')}&order=created_at.desc&limit=${limit}&offset=${offset}`,
        });

        const [{ doctors, doctorMap }, slotRows] = await Promise.all([
          fetchDoctorMapSubset(cfg, testPage.rows.map((r) => r.doctor_id)),
          (() => {
            const targetIds = UUID_REGEX.test(slotsFor)
              ? [slotsFor]
              : testPage.rows.map((r) => r.id).filter((id) => UUID_REGEX.test(id));
            if (targetIds.length === 0) return Promise.resolve([]);
            return supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: `lab_test_slots?select=id,lab_test_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&lab_test_id=in.(${targetIds.join(',')})&slot_date=gte.${encodeURIComponent(
                today
              )}&order=slot_date.asc,slot_time.asc&limit=100`,
            }).catch(() => []);
          })(),
        ]);

        const labTests = testPage.rows.map((row) => serializeLabTestRow(row, doctorMap));
        const slots = (Array.isArray(slotRows) ? slotRows : []).map(serializeLabSlotRow);
        const total = testPage.hasExactCount ? testPage.total : offset + labTests.length;
        const hasMore = testPage.hasExactCount ? offset + labTests.length < total : labTests.length >= limit;

        return {
          ok: true,
          tablesReady: true,
          deliveryConfig: DELIVERY_CONFIG,
          paymentConfig: basePayment,
          labTests,
          slots,
          doctors,
          total,
          offset,
          limit,
          hasMore,
        };
      } catch (err) {
        if (isMissingRelationError(err)) {
          return {
            ok: true,
            tablesReady: false,
            deliveryConfig: DELIVERY_CONFIG,
            paymentConfig: basePayment,
            labTests: [],
            slots: [],
            doctors: [],
            total: 0,
            offset,
            limit,
            hasMore: false,
          };
        }
        return { errorStatus: 502, errorMsg: sanitizePublicError(err, 'Unable to load lab tests.') };
      }
    },
  });

  if (value.errorStatus) return errorResponse(value.errorMsg, value.errorStatus);
  if (useCache && value.tablesReady) {
    return cachedPublicJsonResponse(request, value, {
      maxAgeSeconds: 30,
      staleWhileRevalidateSeconds: 120,
      cacheStatus,
    });
  }
  return jsonResponse(value);
}

function validateSatanpurVisitDetails({
  isHome,
  villageName,
  addressLine,
  distanceKm,
  clinicAddress,
  villageErrorMessage,
  missingAddressMessage,
  distanceErrorLabel,
}) {
  if (!isHome) {
    return {
      ok: true,
      validatedVillage: DELIVERY_CONFIG.allowedVillage,
      validatedAddress: clinicAddress,
      validatedDistanceKm: 0,
      feeInr: 0,
    };
  }
  const cleanVillage = normalizeFullName(villageName);
  if (cleanVillage.toLowerCase() !== DELIVERY_CONFIG.allowedVillage.toLowerCase()) {
    return {
      ok: false,
      response: errorResponse(villageErrorMessage, 400),
    };
  }
  const cleanAddress = typeof addressLine === 'string' ? addressLine.trim().slice(0, 220) : '';
  if (cleanAddress.length < 5) {
    return {
      ok: false,
      response: errorResponse(missingAddressMessage, 400),
    };
  }
  const numericDistance = Number(distanceKm);
  if (!Number.isFinite(numericDistance) || numericDistance <= 0 || numericDistance > DELIVERY_CONFIG.maxDistanceKm) {
    return {
      ok: false,
      response: errorResponse(
        `${distanceErrorLabel} must be between 0.1 km and ${DELIVERY_CONFIG.maxDistanceKm} km in ${DELIVERY_CONFIG.allowedVillage}.`,
        400
      ),
    };
  }
  const validatedDistanceKm = Math.round(numericDistance * 100) / 100;
  return {
    ok: true,
    validatedVillage: DELIVERY_CONFIG.allowedVillage,
    validatedAddress: cleanAddress,
    validatedDistanceKm,
    feeInr: calculateDeliveryFeeInr(validatedDistanceKm),
  };
}

async function validateLabTestBookingInput(payload, env) {
  const writeCheck = requireSupabaseWriteOrError(env);
  if (!writeCheck.ok) return writeCheck;
  const { cfg } = writeCheck;

  const labTestId = typeof payload.labTestId === 'string' ? payload.labTestId.trim() : '';
  const slotId = typeof payload.slotId === 'string' ? payload.slotId.trim() : '';
  const collectionMode = payload.collectionMode === 'home_collection' ? 'home_collection' : 'lab_visit';

  if (!UUID_REGEX.test(labTestId) || !UUID_REGEX.test(slotId)) {
    return {
      ok: false,
      response: errorResponse('Please select a valid lab test and available time slot.', 400),
    };
  }

  const patient = validatePatientDetails(payload);
  if (!patient.ok) return patient;

  const visitCheck = validateSatanpurVisitDetails({
    isHome: collectionMode === 'home_collection',
    villageName: payload.villageName,
    addressLine: payload.addressLine,
    distanceKm: payload.distanceKm,
    clinicAddress: `Medicsys Diagnostic Counter — ${DELIVERY_CONFIG.storeAddress}`,
    villageErrorMessage: `Home sample collection is available exclusively in ${DELIVERY_CONFIG.allowedVillage} village. Choose Lab Visit for other areas.`,
    missingAddressMessage: 'Please enter your complete address in Satanpur for sample collection.',
    distanceErrorLabel: 'Home sample collection distance',
  });
  if (!visitCheck.ok) return visitCheck;

  const {
    validatedVillage,
    validatedAddress,
    validatedDistanceKm,
    feeInr: collectionFeeInr,
  } = visitCheck;

  let testRows;
  let slotRows;
  try {
    [testRows, slotRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `lab_tests?id=eq.${encodeURIComponent(labTestId)}&is_active=eq.true&limit=1`,
      }),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `lab_test_slots?id=eq.${encodeURIComponent(slotId)}&lab_test_id=eq.${encodeURIComponent(
          labTestId
        )}&limit=1`,
      }),
    ]);
  } catch (err) {
    return {
      ok: false,
      response: errorResponse(
        isMissingRelationError(err)
          ? 'Lab test schedule is not initialized yet.'
          : sanitizePublicError(err, 'Unable to verify lab test availability.'),
        isMissingRelationError(err) ? 503 : 502
      ),
    };
  }

  const testRow = Array.isArray(testRows) ? testRows[0] : null;
  if (!testRow) {
    return { ok: false, response: errorResponse('Selected lab test is unavailable.', 404) };
  }
  const slotRow = Array.isArray(slotRows) ? slotRows[0] : null;
  if (!slotRow) {
    return { ok: false, response: errorResponse('Selected lab time slot does not exist.', 404) };
  }
  if (slotRow.is_booked) {
    return {
      ok: false,
      response: errorResponse(
        'This lab test time slot is already booked by another patient. Please pick another slot.',
        409
      ),
    };
  }

  const labTest = serializeLabTestRow(testRow);
  const slot = serializeLabSlotRow(slotRow);
  const totalInr = Math.round((labTest.priceInr + collectionFeeInr) * 100) / 100;

  return {
    ok: true,
    cfg,
    labTest,
    slot,
    collectionMode,
    validatedVillage,
    validatedAddress,
    validatedDistanceKm,
    collectionFeeInr,
    totalInr,
    patient,
  };
}

async function handleLabTestRazorpayOrder(request, env) {
  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const check = await validateLabTestBookingInput(parsed.data, env);
  if (!check.ok) return check.response;

  return initiateBookingRazorpayOrder({
    amountInr: check.totalInr,
    prefix: 'LAB',
    notes: {
      service: 'Lab Test',
      lab_test: check.labTest.name,
      slot_date: check.slot.slotDate,
      slot_time: check.slot.slotTime,
      patient_phone: check.patient.cleanPhone,
    },
    request,
    env,
  });
}

async function handleBookLabTest(request, env) {
  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const check = await validateLabTestBookingInput(parsed.data, env);
  if (!check.ok) return check.response;

  const {
    cfg,
    labTest,
    slot,
    collectionMode,
    validatedVillage,
    validatedAddress,
    validatedDistanceKm,
    collectionFeeInr,
    totalInr,
    patient,
  } = check;

  const paymentCheck = await verifyBookingPayment({
    paymentMethod: parsed.data.paymentMethod,
    razorpayOrderId: parsed.data.razorpayOrderId,
    razorpayPaymentId: parsed.data.razorpayPaymentId,
    razorpaySignature: parsed.data.razorpaySignature,
    checkoutToken: parsed.data.checkoutToken,
    expectedAmountInr: totalInr,
    defaultBookingNumber: generateBookingNumber('LAB'),
    request,
    env,
  });
  if (!paymentCheck.ok) return paymentCheck.response;

  const nowIso = new Date().toISOString();
  let claimedSlots;
  try {
    claimedSlots = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `lab_test_slots?id=eq.${encodeURIComponent(slot.id)}&lab_test_id=eq.${encodeURIComponent(
        labTest.id
      )}&is_booked=eq.false`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        is_booked: true,
        booked_at: nowIso,
      },
    });
  } catch (err) {
    await paymentCheck.releaseIfNeeded?.();
    return errorResponse(sanitizePublicError(err, 'Unable to reserve lab test slot.'), 502);
  }

  if (!Array.isArray(claimedSlots) || claimedSlots.length === 0) {
    await paymentCheck.releaseIfNeeded?.();
    return errorResponse(
      'This lab test time slot was just booked by another patient. Please pick another available time slot.',
      409
    );
  }

  const bookingNumber = paymentCheck.bookingNumber;
  const qrToken = await createQrVerificationToken({
    kind: 'lab_test',
    refNumber: bookingNumber,
    customerName: patient.cleanName,
    env,
  });
  const qrVerifyUrl = buildQrScanUrl({
    origin: resolvePublicOrigin(request),
    kind: 'lab_test',
    refNumber: bookingNumber,
    customerName: patient.cleanName,
    token: qrToken,
  });

  const doctorId = slot.doctorId || labTest.doctorId || null;
  let createdBooking;
  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'lab_test_bookings',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        booking_number: bookingNumber,
        lab_test_id: labTest.id,
        slot_id: slot.id,
        doctor_id: doctorId,
        patient_name: patient.cleanName,
        patient_phone: patient.cleanPhone,
        patient_email: patient.cleanEmail,
        patient_age: patient.parsedAge,
        collection_mode: collectionMode,
        village_name: validatedVillage,
        address_line: validatedAddress,
        distance_km: validatedDistanceKm,
        test_fee_inr: labTest.priceInr,
        collection_fee_inr: collectionFeeInr,
        total_inr: totalInr,
        notes: patient.cleanNotes,
        payment_method: parsed.data.paymentMethod,
        payment_status: paymentCheck.paymentStatus,
        payment_reference: paymentCheck.paymentReference,
        razorpay_order_id: paymentCheck.verifiedRazorpayOrderId,
        qr_token: qrToken,
        booking_status: 'confirmed',
      },
    });
    createdBooking = Array.isArray(inserted) ? inserted[0] : inserted;
  } catch (err) {
    await paymentCheck.releaseIfNeeded?.();
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `lab_test_slots?id=eq.${encodeURIComponent(slot.id)}`,
      method: 'PATCH',
      body: { is_booked: false, booked_at: null },
    }).catch(() => {});
    const status = err.code === '23505' ? 409 : 502;
    return errorResponse(
      err.code === '23505'
        ? 'This lab test slot was just booked by another patient.'
        : sanitizePublicError(err, 'Unable to confirm lab test booking.'),
      status
    );
  }

  let emailNotification = { attempted: false, sent: false };
  if (parsed.data.paymentMethod === 'razorpay' && patient.cleanEmail) {
    const mailRes = await sendPaymentInvoiceEmail({
      toEmail: patient.cleanEmail,
      toName: patient.cleanName,
      customerPhone: patient.cleanPhone,
      invoiceType: 'Lab Test Booking',
      referenceNumber: bookingNumber,
      razorpayPaymentId: paymentCheck.paymentReference,
      razorpayOrderId: paymentCheck.verifiedRazorpayOrderId,
      items: [
        {
          name: labTest.name,
          subtitle: `${labTest.sampleType} • ${slot.slotDate} at ${slot.slotTime}`,
          quantity: 1,
          unitPriceInr: labTest.priceInr,
          lineTotalInr: labTest.priceInr,
        },
      ],
      subtotalInr: labTest.priceInr,
      extraFeeLabel:
        collectionMode === 'home_collection'
          ? `Home Sample Collection (${validatedDistanceKm} km)`
          : 'Walk-in Lab Visit',
      extraFeeInr: collectionFeeInr,
      totalInr,
      fulfillmentSummary: `${labTest.name} on ${slot.slotDate} (${slot.slotTime}) — ${validatedAddress}`,
      qrVerifyUrl,
      qrToken,
      createdAt: nowIso,
      env,
    });
    emailNotification = mailRes.ok
      ? { attempted: true, sent: true, fromEmail: mailRes.fromEmail, filename: mailRes.filename }
      : { attempted: true, sent: false, error: mailRes.error };
  }

  return jsonResponse(
    {
      ok: true,
      emailNotification,
      booking: {
        id: createdBooking?.id || '',
        bookingNumber,
        labTestId: labTest.id,
        labTestName: labTest.name,
        sampleType: labTest.sampleType,
        slotId: slot.id,
        slotDate: slot.slotDate,
        slotTime: slot.slotTime,
        patientName: patient.cleanName,
        patientPhone: patient.cleanPhone,
        patientEmail: patient.cleanEmail,
        collectionMode,
        addressLine: validatedAddress,
        distanceKm: validatedDistanceKm,
        testFeeInr: labTest.priceInr,
        collectionFeeInr,
        totalInr,
        paymentMethod: parsed.data.paymentMethod,
        paymentStatus: paymentCheck.paymentStatus,
        paymentReference: paymentCheck.paymentReference,
        razorpayOrderId: paymentCheck.verifiedRazorpayOrderId,
        bookingStatus: 'confirmed',
        qrToken,
        qrVerifyUrl,
        createdAt: createdBooking?.created_at || nowIso,
      },
    },
    201
  );
}

async function handleGetPhysiotherapy(env, request = null, url = null) {
  const cfg = resolveSupabaseConfig(env);
  const rzp = resolveRazorpayConfig(env);
  const basePayment = {
    razorpayConfigured: rzp.configured,
    razorpayMode: rzp.mode,
  };
  const params = url?.searchParams || null;
  const { limit, offset } = parsePaginationParams(params, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: MAX_CATALOG_PAGE_SIZE,
  });
  const category = sanitizePostgrestSearchTerm(params?.get('category') || '');
  const slotsFor = String(params?.get('slotsFor') || '').trim();
  const useCache = params?.get('cache') === '1';

  if (!cfg.hasReadAccess) {
    return jsonResponse({
      ok: true,
      tablesReady: false,
      deliveryConfig: DELIVERY_CONFIG,
      paymentConfig: basePayment,
      physiotherapyServices: [],
      slots: [],
      doctors: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
    });
  }

  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'services',
    key: `physio:${cfg.url}:${offset}:${limit}:${category.toLowerCase()}:${slotsFor}`,
    ttlMs: useCache ? 30_000 : 0,
    shouldCache: (res) => Boolean(res && res.ok && res.tablesReady),
    loader: async () => {
      try {
        const today = getTodayIsoDate();
        const filters = ['is_active=eq.true'];
        if (category && category.toLowerCase() !== 'all') {
          filters.push(`category=eq.${encodeURIComponent(category)}`);
        }
        const svcPage = await supabasePagedRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: `physiotherapy_services?select=id,doctor_id,name,slug,category,therapist_name,session_duration,price_inr,mrp_inr,preparation,description,image_url,image_path,is_active,created_at&${filters.join('&')}&order=created_at.desc&limit=${limit}&offset=${offset}`,
        });

        const [{ doctors, doctorMap }, slotRows] = await Promise.all([
          fetchDoctorMapSubset(cfg, svcPage.rows.map((r) => r.doctor_id)),
          (() => {
            const targetIds = UUID_REGEX.test(slotsFor)
              ? [slotsFor]
              : svcPage.rows.map((r) => r.id).filter((id) => UUID_REGEX.test(id));
            if (targetIds.length === 0) return Promise.resolve([]);
            return supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: `physiotherapy_slots?select=id,physiotherapy_service_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&physiotherapy_service_id=in.(${targetIds.join(',')})&slot_date=gte.${encodeURIComponent(
                today
              )}&order=slot_date.asc,slot_time.asc&limit=100`,
            }).catch(() => []);
          })(),
        ]);

        const physiotherapyServices = svcPage.rows.map((row) =>
          serializePhysioServiceRow(row, doctorMap)
        );
        const slots = (Array.isArray(slotRows) ? slotRows : []).map(serializePhysioSlotRow);
        const total = svcPage.hasExactCount ? svcPage.total : offset + physiotherapyServices.length;
        const hasMore = svcPage.hasExactCount
          ? offset + physiotherapyServices.length < total
          : physiotherapyServices.length >= limit;

        return {
          ok: true,
          tablesReady: true,
          deliveryConfig: DELIVERY_CONFIG,
          paymentConfig: basePayment,
          physiotherapyServices,
          slots,
          doctors,
          total,
          offset,
          limit,
          hasMore,
        };
      } catch (err) {
        if (isMissingRelationError(err)) {
          return {
            ok: true,
            tablesReady: false,
            deliveryConfig: DELIVERY_CONFIG,
            paymentConfig: basePayment,
            physiotherapyServices: [],
            slots: [],
            doctors: [],
            total: 0,
            offset,
            limit,
            hasMore: false,
          };
        }
        return { errorStatus: 502, errorMsg: sanitizePublicError(err, 'Unable to load physiotherapy sessions.') };
      }
    },
  });

  if (value.errorStatus) return errorResponse(value.errorMsg, value.errorStatus);
  if (useCache && value.tablesReady) {
    return cachedPublicJsonResponse(request, value, {
      maxAgeSeconds: 30,
      staleWhileRevalidateSeconds: 120,
      cacheStatus,
    });
  }
  return jsonResponse(value);
}

async function validatePhysioBookingInput(payload, env) {
  const writeCheck = requireSupabaseWriteOrError(env);
  if (!writeCheck.ok) return writeCheck;
  const { cfg } = writeCheck;

  const physiotherapyServiceId =
    typeof payload.physiotherapyServiceId === 'string' ? payload.physiotherapyServiceId.trim() : '';
  const slotId = typeof payload.slotId === 'string' ? payload.slotId.trim() : '';
  const visitMode = payload.visitMode === 'home_visit' ? 'home_visit' : 'clinic_visit';

  if (!UUID_REGEX.test(physiotherapyServiceId) || !UUID_REGEX.test(slotId)) {
    return {
      ok: false,
      response: errorResponse('Please select a valid physiotherapy session and available time slot.', 400),
    };
  }

  const patient = validatePatientDetails(payload);
  if (!patient.ok) return patient;

  const visitCheck = validateSatanpurVisitDetails({
    isHome: visitMode === 'home_visit',
    villageName: payload.villageName,
    addressLine: payload.addressLine,
    distanceKm: payload.distanceKm,
    clinicAddress: `Medicsys Physiotherapy Clinic — ${DELIVERY_CONFIG.storeAddress}`,
    villageErrorMessage: `Home physiotherapy visits are available exclusively in ${DELIVERY_CONFIG.allowedVillage} village. Choose In-Clinic Visit for other areas.`,
    missingAddressMessage: 'Please enter your complete address in Satanpur for the home physiotherapy visit.',
    distanceErrorLabel: 'Home physiotherapy visit distance',
  });
  if (!visitCheck.ok) return visitCheck;

  let serviceRows;
  let slotRows;
  try {
    [serviceRows, slotRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `physiotherapy_services?id=eq.${encodeURIComponent(physiotherapyServiceId)}&is_active=eq.true&limit=1`,
      }),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `physiotherapy_slots?id=eq.${encodeURIComponent(slotId)}&physiotherapy_service_id=eq.${encodeURIComponent(
          physiotherapyServiceId
        )}&limit=1`,
      }),
    ]);
  } catch (err) {
    return {
      ok: false,
      response: errorResponse(
        isMissingRelationError(err)
          ? 'Physiotherapy schedule is not initialized yet.'
          : sanitizePublicError(err, 'Unable to verify physiotherapy availability.'),
        isMissingRelationError(err) ? 503 : 502
      ),
    };
  }

  const serviceRow = Array.isArray(serviceRows) ? serviceRows[0] : null;
  if (!serviceRow) {
    return { ok: false, response: errorResponse('Selected physiotherapy session is unavailable.', 404) };
  }
  const slotRow = Array.isArray(slotRows) ? slotRows[0] : null;
  if (!slotRow) {
    return { ok: false, response: errorResponse('Selected physiotherapy time slot does not exist.', 404) };
  }
  if (slotRow.is_booked) {
    return {
      ok: false,
      response: errorResponse(
        'This physiotherapy time slot is already booked by another patient. Please pick another slot.',
        409
      ),
    };
  }

  const physioService = serializePhysioServiceRow(serviceRow);
  const slot = serializePhysioSlotRow(slotRow);
  const visitFeeInr = visitCheck.feeInr;
  const totalInr = Math.round((physioService.priceInr + visitFeeInr) * 100) / 100;

  return {
    ok: true,
    cfg,
    physioService,
    slot,
    visitMode,
    validatedVillage: visitCheck.validatedVillage,
    validatedAddress: visitCheck.validatedAddress,
    validatedDistanceKm: visitCheck.validatedDistanceKm,
    visitFeeInr,
    totalInr,
    patient,
  };
}

async function handlePhysioRazorpayOrder(request, env) {
  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const check = await validatePhysioBookingInput(parsed.data, env);
  if (!check.ok) return check.response;

  return initiateBookingRazorpayOrder({
    amountInr: check.totalInr,
    prefix: 'PHY',
    notes: {
      service: 'Physiotherapy',
      therapy: check.physioService.name,
      slot_date: check.slot.slotDate,
      slot_time: check.slot.slotTime,
      patient_phone: check.patient.cleanPhone,
    },
    request,
    env,
  });
}

async function handleBookPhysiotherapy(request, env) {
  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const check = await validatePhysioBookingInput(parsed.data, env);
  if (!check.ok) return check.response;

  const {
    cfg,
    physioService,
    slot,
    visitMode,
    validatedVillage,
    validatedAddress,
    validatedDistanceKm,
    visitFeeInr,
    totalInr,
    patient,
  } = check;

  const paymentCheck = await verifyBookingPayment({
    paymentMethod: parsed.data.paymentMethod,
    razorpayOrderId: parsed.data.razorpayOrderId,
    razorpayPaymentId: parsed.data.razorpayPaymentId,
    razorpaySignature: parsed.data.razorpaySignature,
    checkoutToken: parsed.data.checkoutToken,
    expectedAmountInr: totalInr,
    defaultBookingNumber: generateBookingNumber('PHY'),
    request,
    env,
  });
  if (!paymentCheck.ok) return paymentCheck.response;

  const nowIso = new Date().toISOString();
  let claimedSlots;
  try {
    claimedSlots = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `physiotherapy_slots?id=eq.${encodeURIComponent(slot.id)}&physiotherapy_service_id=eq.${encodeURIComponent(
        physioService.id
      )}&is_booked=eq.false`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        is_booked: true,
        booked_at: nowIso,
      },
    });
  } catch (err) {
    await paymentCheck.releaseIfNeeded?.();
    return errorResponse(sanitizePublicError(err, 'Unable to reserve physiotherapy slot.'), 502);
  }

  if (!Array.isArray(claimedSlots) || claimedSlots.length === 0) {
    await paymentCheck.releaseIfNeeded?.();
    return errorResponse(
      'This physiotherapy time slot was just booked by another patient. Please pick another available time slot.',
      409
    );
  }

  const bookingNumber = paymentCheck.bookingNumber;
  const qrToken = await createQrVerificationToken({
    kind: 'physiotherapy',
    refNumber: bookingNumber,
    customerName: patient.cleanName,
    env,
  });
  const qrVerifyUrl = buildQrScanUrl({
    origin: resolvePublicOrigin(request),
    kind: 'physiotherapy',
    refNumber: bookingNumber,
    customerName: patient.cleanName,
    token: qrToken,
  });

  const doctorId = slot.doctorId || physioService.doctorId || null;
  let createdBooking;
  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'physiotherapy_bookings',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        booking_number: bookingNumber,
        physiotherapy_service_id: physioService.id,
        slot_id: slot.id,
        doctor_id: doctorId,
        patient_name: patient.cleanName,
        patient_phone: patient.cleanPhone,
        patient_email: patient.cleanEmail,
        patient_age: patient.parsedAge,
        visit_mode: visitMode,
        village_name: validatedVillage,
        address_line: validatedAddress,
        distance_km: validatedDistanceKm,
        session_fee_inr: physioService.priceInr,
        visit_fee_inr: visitFeeInr,
        total_inr: totalInr,
        notes: patient.cleanNotes,
        payment_method: parsed.data.paymentMethod,
        payment_status: paymentCheck.paymentStatus,
        payment_reference: paymentCheck.paymentReference,
        razorpay_order_id: paymentCheck.verifiedRazorpayOrderId,
        qr_token: qrToken,
        booking_status: 'confirmed',
      },
    });
    createdBooking = Array.isArray(inserted) ? inserted[0] : inserted;
  } catch (err) {
    await paymentCheck.releaseIfNeeded?.();
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `physiotherapy_slots?id=eq.${encodeURIComponent(slot.id)}`,
      method: 'PATCH',
      body: { is_booked: false, booked_at: null },
    }).catch(() => {});
    const status = err.code === '23505' ? 409 : 502;
    return errorResponse(
      err.code === '23505'
        ? 'This physiotherapy slot was just booked by another patient.'
        : sanitizePublicError(err, 'Unable to confirm physiotherapy booking.'),
      status
    );
  }

  let emailNotification = { attempted: false, sent: false };
  if (parsed.data.paymentMethod === 'razorpay' && patient.cleanEmail) {
    const mailRes = await sendPaymentInvoiceEmail({
      toEmail: patient.cleanEmail,
      toName: patient.cleanName,
      customerPhone: patient.cleanPhone,
      invoiceType: 'Physiotherapy Session',
      referenceNumber: bookingNumber,
      razorpayPaymentId: paymentCheck.paymentReference,
      razorpayOrderId: paymentCheck.verifiedRazorpayOrderId,
      items: [
        {
          name: physioService.name,
          subtitle: `${physioService.therapistName} (${physioService.sessionDuration}) • ${slot.slotDate} at ${slot.slotTime}`,
          quantity: 1,
          unitPriceInr: physioService.priceInr,
          lineTotalInr: physioService.priceInr,
        },
      ],
      subtotalInr: physioService.priceInr,
      extraFeeLabel:
        visitMode === 'home_visit'
          ? `Home Physio Visit (${validatedDistanceKm} km)`
          : 'In-Clinic Physiotherapy Session',
      extraFeeInr: visitFeeInr,
      totalInr,
      fulfillmentSummary: `${physioService.name} on ${slot.slotDate} (${slot.slotTime}) — ${validatedAddress}`,
      qrVerifyUrl,
      qrToken,
      createdAt: nowIso,
      env,
    });
    emailNotification = mailRes.ok
      ? { attempted: true, sent: true, fromEmail: mailRes.fromEmail, filename: mailRes.filename }
      : { attempted: true, sent: false, error: mailRes.error };
  }

  return jsonResponse(
    {
      ok: true,
      emailNotification,
      booking: {
        id: createdBooking?.id || '',
        bookingNumber,
        physiotherapyServiceId: physioService.id,
        serviceName: physioService.name,
        therapistName: physioService.therapistName,
        sessionDuration: physioService.sessionDuration,
        slotId: slot.id,
        slotDate: slot.slotDate,
        slotTime: slot.slotTime,
        patientName: patient.cleanName,
        patientPhone: patient.cleanPhone,
        patientEmail: patient.cleanEmail,
        visitMode,
        addressLine: validatedAddress,
        distanceKm: validatedDistanceKm,
        sessionFeeInr: physioService.priceInr,
        visitFeeInr,
        totalInr,
        paymentMethod: parsed.data.paymentMethod,
        paymentStatus: paymentCheck.paymentStatus,
        paymentReference: paymentCheck.paymentReference,
        razorpayOrderId: paymentCheck.verifiedRazorpayOrderId,
        bookingStatus: 'confirmed',
        qrToken,
        qrVerifyUrl,
        createdAt: createdBooking?.created_at || nowIso,
      },
    },
    201
  );
}

async function handleGetVaccination(env, request = null, url = null) {
  const cfg = resolveSupabaseConfig(env);
  const rzp = resolveRazorpayConfig(env);
  const basePayment = {
    razorpayConfigured: rzp.configured,
    razorpayMode: rzp.mode,
  };
  const params = url?.searchParams || null;
  const { limit, offset } = parsePaginationParams(params, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: MAX_CATALOG_PAGE_SIZE,
  });
  const category = sanitizePostgrestSearchTerm(params?.get('category') || '');
  const slotsFor = String(params?.get('slotsFor') || '').trim();
  const useCache = params?.get('cache') === '1';

  if (!cfg.hasReadAccess) {
    return jsonResponse({
      ok: true,
      tablesReady: false,
      deliveryConfig: DELIVERY_CONFIG,
      paymentConfig: basePayment,
      vaccinationServices: [],
      slots: [],
      doctors: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
    });
  }

  const { value, cacheStatus } = await withSingleflightCache({
    namespace: 'services',
    key: `vac:${cfg.url}:${offset}:${limit}:${category.toLowerCase()}:${slotsFor}`,
    ttlMs: useCache ? 30_000 : 0,
    shouldCache: (res) => Boolean(res && res.ok && res.tablesReady),
    loader: async () => {
      try {
        const today = getTodayIsoDate();
        const filters = ['is_active=eq.true'];
        if (category && category.toLowerCase() !== 'all') {
          filters.push(`category=eq.${encodeURIComponent(category)}`);
        }
        const svcPage = await supabasePagedRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: `vaccination_services?select=id,doctor_id,name,slug,category,age_group,dose_info,price_inr,mrp_inr,preparation,description,image_url,image_path,is_active,created_at&${filters.join('&')}&order=created_at.desc&limit=${limit}&offset=${offset}`,
        });

        const [{ doctors, doctorMap }, slotRows] = await Promise.all([
          fetchDoctorMapSubset(cfg, svcPage.rows.map((r) => r.doctor_id)),
          (() => {
            const targetIds = UUID_REGEX.test(slotsFor)
              ? [slotsFor]
              : svcPage.rows.map((r) => r.id).filter((id) => UUID_REGEX.test(id));
            if (targetIds.length === 0) return Promise.resolve([]);
            return supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.readKey,
              path: `vaccination_slots?select=id,vaccination_service_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&vaccination_service_id=in.(${targetIds.join(',')})&slot_date=gte.${encodeURIComponent(
                today
              )}&order=slot_date.asc,slot_time.asc&limit=100`,
            }).catch(() => []);
          })(),
        ]);

        const vaccinationServices = svcPage.rows.map((row) =>
          serializeVaccinationServiceRow(row, doctorMap)
        );
        const slots = (Array.isArray(slotRows) ? slotRows : []).map(serializeVaccinationSlotRow);
        const total = svcPage.hasExactCount ? svcPage.total : offset + vaccinationServices.length;
        const hasMore = svcPage.hasExactCount
          ? offset + vaccinationServices.length < total
          : vaccinationServices.length >= limit;

        return {
          ok: true,
          tablesReady: true,
          deliveryConfig: DELIVERY_CONFIG,
          paymentConfig: basePayment,
          vaccinationServices,
          slots,
          doctors,
          total,
          offset,
          limit,
          hasMore,
        };
      } catch (err) {
        if (isMissingRelationError(err)) {
          return {
            ok: true,
            tablesReady: false,
            deliveryConfig: DELIVERY_CONFIG,
            paymentConfig: basePayment,
            vaccinationServices: [],
            slots: [],
            doctors: [],
            total: 0,
            offset,
            limit,
            hasMore: false,
          };
        }
        return { errorStatus: 502, errorMsg: sanitizePublicError(err, 'Unable to load vaccination services.') };
      }
    },
  });

  if (value.errorStatus) return errorResponse(value.errorMsg, value.errorStatus);
  if (useCache && value.tablesReady) {
    return cachedPublicJsonResponse(request, value, {
      maxAgeSeconds: 30,
      staleWhileRevalidateSeconds: 120,
      cacheStatus,
    });
  }
  return jsonResponse(value);
}

async function validateVaccinationBookingInput(payload, env) {
  const writeCheck = requireSupabaseWriteOrError(env);
  if (!writeCheck.ok) return writeCheck;
  const { cfg } = writeCheck;

  const vaccinationServiceId =
    typeof payload.vaccinationServiceId === 'string' ? payload.vaccinationServiceId.trim() : '';
  const slotId = typeof payload.slotId === 'string' ? payload.slotId.trim() : '';
  const visitMode = payload.visitMode === 'home_visit' ? 'home_visit' : 'clinic_visit';

  if (!UUID_REGEX.test(vaccinationServiceId) || !UUID_REGEX.test(slotId)) {
    return {
      ok: false,
      response: errorResponse('Please select a valid vaccination service and available time slot.', 400),
    };
  }

  const patient = validatePatientDetails(payload);
  if (!patient.ok) return patient;

  const visitCheck = validateSatanpurVisitDetails({
    isHome: visitMode === 'home_visit',
    villageName: payload.villageName,
    addressLine: payload.addressLine,
    distanceKm: payload.distanceKm,
    clinicAddress: `Medicsys Vaccination Desk — ${DELIVERY_CONFIG.storeAddress}`,
    villageErrorMessage: `Home vaccination visits are available exclusively in ${DELIVERY_CONFIG.allowedVillage} village. Choose In-Clinic Visit for other areas.`,
    missingAddressMessage: 'Please enter your complete address in Satanpur for the home vaccination visit.',
    distanceErrorLabel: 'Home vaccination visit distance',
  });
  if (!visitCheck.ok) return visitCheck;

  let serviceRows;
  let slotRows;
  try {
    [serviceRows, slotRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `vaccination_services?id=eq.${encodeURIComponent(vaccinationServiceId)}&is_active=eq.true&limit=1`,
      }),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `vaccination_slots?id=eq.${encodeURIComponent(slotId)}&vaccination_service_id=eq.${encodeURIComponent(
          vaccinationServiceId
        )}&limit=1`,
      }),
    ]);
  } catch (err) {
    return {
      ok: false,
      response: errorResponse(
        isMissingRelationError(err)
          ? 'Vaccination schedule is not initialized yet.'
          : sanitizePublicError(err, 'Unable to verify vaccination availability.'),
        isMissingRelationError(err) ? 503 : 502
      ),
    };
  }

  const serviceRow = Array.isArray(serviceRows) ? serviceRows[0] : null;
  if (!serviceRow) {
    return { ok: false, response: errorResponse('Selected vaccination service is unavailable.', 404) };
  }
  const slotRow = Array.isArray(slotRows) ? slotRows[0] : null;
  if (!slotRow) {
    return { ok: false, response: errorResponse('Selected vaccination time slot does not exist.', 404) };
  }
  if (slotRow.is_booked) {
    return {
      ok: false,
      response: errorResponse(
        'This vaccination time slot is already booked by another patient. Please pick another slot.',
        409
      ),
    };
  }

  const vaccineService = serializeVaccinationServiceRow(serviceRow);
  const slot = serializeVaccinationSlotRow(slotRow);
  const visitFeeInr = visitCheck.feeInr;
  const totalInr = Math.round((vaccineService.priceInr + visitFeeInr) * 100) / 100;

  return {
    ok: true,
    cfg,
    vaccineService,
    slot,
    visitMode,
    validatedVillage: visitCheck.validatedVillage,
    validatedAddress: visitCheck.validatedAddress,
    validatedDistanceKm: visitCheck.validatedDistanceKm,
    visitFeeInr,
    totalInr,
    patient,
  };
}

async function handleVaccinationRazorpayOrder(request, env) {
  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const check = await validateVaccinationBookingInput(parsed.data, env);
  if (!check.ok) return check.response;

  return initiateBookingRazorpayOrder({
    amountInr: check.totalInr,
    prefix: 'VAC',
    notes: {
      service: 'Vaccination',
      vaccine: check.vaccineService.name,
      slot_date: check.slot.slotDate,
      slot_time: check.slot.slotTime,
      patient_phone: check.patient.cleanPhone,
    },
    request,
    env,
  });
}

async function handleBookVaccination(request, env) {
  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const check = await validateVaccinationBookingInput(parsed.data, env);
  if (!check.ok) return check.response;

  const {
    cfg,
    vaccineService,
    slot,
    visitMode,
    validatedVillage,
    validatedAddress,
    validatedDistanceKm,
    visitFeeInr,
    totalInr,
    patient,
  } = check;

  const paymentCheck = await verifyBookingPayment({
    paymentMethod: parsed.data.paymentMethod,
    razorpayOrderId: parsed.data.razorpayOrderId,
    razorpayPaymentId: parsed.data.razorpayPaymentId,
    razorpaySignature: parsed.data.razorpaySignature,
    checkoutToken: parsed.data.checkoutToken,
    expectedAmountInr: totalInr,
    defaultBookingNumber: generateBookingNumber('VAC'),
    request,
    env,
  });
  if (!paymentCheck.ok) return paymentCheck.response;

  const nowIso = new Date().toISOString();
  let claimedSlots;
  try {
    claimedSlots = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `vaccination_slots?id=eq.${encodeURIComponent(slot.id)}&vaccination_service_id=eq.${encodeURIComponent(
        vaccineService.id
      )}&is_booked=eq.false`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        is_booked: true,
        booked_at: nowIso,
      },
    });
  } catch (err) {
    await paymentCheck.releaseIfNeeded?.();
    return errorResponse(sanitizePublicError(err, 'Unable to reserve vaccination slot.'), 502);
  }

  if (!Array.isArray(claimedSlots) || claimedSlots.length === 0) {
    await paymentCheck.releaseIfNeeded?.();
    return errorResponse(
      'This vaccination time slot was just booked by another patient. Please pick another available time slot.',
      409
    );
  }

  const bookingNumber = paymentCheck.bookingNumber;
  const qrToken = await createQrVerificationToken({
    kind: 'vaccination',
    refNumber: bookingNumber,
    customerName: patient.cleanName,
    env,
  });
  const qrVerifyUrl = buildQrScanUrl({
    origin: resolvePublicOrigin(request),
    kind: 'vaccination',
    refNumber: bookingNumber,
    customerName: patient.cleanName,
    token: qrToken,
  });

  const doctorId = slot.doctorId || vaccineService.doctorId || null;
  let createdBooking;
  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'vaccination_bookings',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        booking_number: bookingNumber,
        vaccination_service_id: vaccineService.id,
        slot_id: slot.id,
        doctor_id: doctorId,
        patient_name: patient.cleanName,
        patient_phone: patient.cleanPhone,
        patient_email: patient.cleanEmail,
        patient_age: patient.parsedAge,
        visit_mode: visitMode,
        village_name: validatedVillage,
        address_line: validatedAddress,
        distance_km: validatedDistanceKm,
        vaccine_fee_inr: vaccineService.priceInr,
        visit_fee_inr: visitFeeInr,
        total_inr: totalInr,
        notes: patient.cleanNotes,
        payment_method: parsed.data.paymentMethod,
        payment_status: paymentCheck.paymentStatus,
        payment_reference: paymentCheck.paymentReference,
        razorpay_order_id: paymentCheck.verifiedRazorpayOrderId,
        qr_token: qrToken,
        booking_status: 'confirmed',
      },
    });
    createdBooking = Array.isArray(inserted) ? inserted[0] : inserted;
  } catch (err) {
    await paymentCheck.releaseIfNeeded?.();
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `vaccination_slots?id=eq.${encodeURIComponent(slot.id)}`,
      method: 'PATCH',
      body: { is_booked: false, booked_at: null },
    }).catch(() => {});
    const status = err.code === '23505' ? 409 : 502;
    return errorResponse(
      err.code === '23505'
        ? 'This vaccination slot was just booked by another patient.'
        : sanitizePublicError(err, 'Unable to confirm vaccination booking.'),
      status
    );
  }

  let emailNotification = { attempted: false, sent: false };
  if (parsed.data.paymentMethod === 'razorpay' && patient.cleanEmail) {
    const mailRes = await sendPaymentInvoiceEmail({
      toEmail: patient.cleanEmail,
      toName: patient.cleanName,
      customerPhone: patient.cleanPhone,
      invoiceType: 'Vaccination Appointment',
      referenceNumber: bookingNumber,
      razorpayPaymentId: paymentCheck.paymentReference,
      razorpayOrderId: paymentCheck.verifiedRazorpayOrderId,
      items: [
        {
          name: vaccineService.name,
          subtitle: `${vaccineService.ageGroup} (${vaccineService.doseInfo}) • ${slot.slotDate} at ${slot.slotTime}`,
          quantity: 1,
          unitPriceInr: vaccineService.priceInr,
          lineTotalInr: vaccineService.priceInr,
        },
      ],
      subtotalInr: vaccineService.priceInr,
      extraFeeLabel:
        visitMode === 'home_visit'
          ? `Home Vaccination Visit (${validatedDistanceKm} km)`
          : 'In-Clinic Vaccination Visit',
      extraFeeInr: visitFeeInr,
      totalInr,
      fulfillmentSummary: `${vaccineService.name} on ${slot.slotDate} (${slot.slotTime}) — ${validatedAddress}`,
      qrVerifyUrl,
      qrToken,
      createdAt: nowIso,
      env,
    });
    emailNotification = mailRes.ok
      ? { attempted: true, sent: true, fromEmail: mailRes.fromEmail, filename: mailRes.filename }
      : { attempted: true, sent: false, error: mailRes.error };
  }

  return jsonResponse(
    {
      ok: true,
      emailNotification,
      booking: {
        id: createdBooking?.id || '',
        bookingNumber,
        vaccinationServiceId: vaccineService.id,
        serviceName: vaccineService.name,
        ageGroup: vaccineService.ageGroup,
        doseInfo: vaccineService.doseInfo,
        slotId: slot.id,
        slotDate: slot.slotDate,
        slotTime: slot.slotTime,
        patientName: patient.cleanName,
        patientPhone: patient.cleanPhone,
        patientEmail: patient.cleanEmail,
        visitMode,
        addressLine: validatedAddress,
        distanceKm: validatedDistanceKm,
        vaccineFeeInr: vaccineService.priceInr,
        visitFeeInr,
        totalInr,
        paymentMethod: parsed.data.paymentMethod,
        paymentStatus: paymentCheck.paymentStatus,
        paymentReference: paymentCheck.paymentReference,
        razorpayOrderId: paymentCheck.verifiedRazorpayOrderId,
        bookingStatus: 'confirmed',
        qrToken,
        qrVerifyUrl,
        createdAt: createdBooking?.created_at || nowIso,
      },
    },
    201
  );
}

function inferQrRecordType(rawType, refNumber) {
  if (
    rawType === 'order' ||
    rawType === 'doctor' ||
    rawType === 'lab_test' ||
    rawType === 'physiotherapy' ||
    rawType === 'vaccination'
  ) {
    return rawType;
  }
  const upper = String(refNumber || '').trim().toUpperCase();
  if (upper.startsWith('DOC-')) return 'doctor';
  if (upper.startsWith('LAB-')) return 'lab_test';
  if (upper.startsWith('PHY-')) return 'physiotherapy';
  if (upper.startsWith('VAC-')) return 'vaccination';
  return 'order';
}

function normalizeVerifyName(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

async function resolveQrRecord({ type, refNumber, name, token, stage = '', request, env }) {
  const writeCheck = requireSupabaseWriteOrError(env);
  if (!writeCheck.ok) return writeCheck;
  const { cfg } = writeCheck;

  const cleanRef = String(refNumber || '').trim().toUpperCase();
  const cleanName = normalizeVerifyName(name);
  if (!cleanRef || cleanName.length < 2) {
    return {
      ok: false,
      response: errorResponse('Please enter both Name and Order / Booking ID.', 400),
    };
  }

  const kind = inferQrRecordType(type, cleanRef);
  const origin = resolvePublicOrigin(request);

  if (kind === 'order') {
    let rows;
    try {
      rows = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `orders?order_number=eq.${encodeURIComponent(cleanRef)}&limit=1`,
      });
    } catch (err) {
      return {
        ok: false,
        response: errorResponse(sanitizePublicError(err, 'Unable to look up order.'), 502),
      };
    }

    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || normalizeVerifyName(row.customer_name) !== cleanName) {
      return {
        ok: false,
        response: errorResponse('No matching delivery order found for that Name and Order ID.', 404),
      };
    }

    if (row.fulfillment_type !== 'delivery') {
      return {
        ok: false,
        response: errorResponse(
          'This order is marked as Store Pickup. QR verification is only required for Home Delivery orders.',
          400
        ),
      };
    }

    const explicitStage = String(stage || '').trim().toLowerCase();
    const cleanProvidedToken = String(token || '').trim().toUpperCase();
    const dispatchQrToken = await createQrVerificationToken({
      kind: 'order',
      refNumber: row.order_number,
      customerName: row.customer_name,
      stage: 'dispatch',
      env,
    });
    const resolvedStage =
      explicitStage === 'dispatch'
        ? 'dispatch'
        : explicitStage === 'delivery'
          ? 'delivery'
          : cleanProvidedToken.startsWith('MQR-D-')
            ? 'dispatch'
            : 'delivery';

    if (token) {
      const tokenOk = await verifyQrVerificationToken({
        providedToken: token,
        storedToken: resolvedStage === 'dispatch' ? '' : row.qr_token || '',
        kind: 'order',
        refNumber: row.order_number,
        customerName: row.customer_name,
        stage: resolvedStage,
        env,
      });
      if (!tokenOk) {
        return { ok: false, response: errorResponse('QR verification token mismatch.', 403) };
      }
    }

    const itemRows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `order_items?order_id=eq.${encodeURIComponent(row.id)}&select=product_name,quantity,line_total_inr`,
    }).catch(() => []);

    const expectedToken =
      row.qr_token ||
      (await createQrVerificationToken({
        kind: 'order',
        refNumber: row.order_number,
        customerName: row.customer_name,
        stage: 'delivery',
        env,
      }));

    const dispatchQrVerifyUrl = buildQrScanUrl({
      origin,
      kind: 'order',
      refNumber: row.order_number,
      customerName: row.customer_name,
      token: dispatchQrToken,
      stage: 'dispatch',
    });
    const deliveryQrVerifyUrl = buildQrScanUrl({
      origin,
      kind: 'order',
      refNumber: row.order_number,
      customerName: row.customer_name,
      token: expectedToken,
      stage: 'delivery',
    });

    return {
      ok: true,
      cfg,
      kind,
      qrStage: resolvedStage,
      row,
      record: {
        type: 'order',
        typeLabel: 'Home Delivery Order',
        id: row.id,
        refNumber: row.order_number,
        customerName: row.customer_name,
        customerPhone: row.customer_phone,
        status: row.order_status,
        isOutForDelivery: row.order_status === 'out_for_delivery',
        isDone: row.order_status === 'completed',
        qrStage: resolvedStage,
        assignedDeliveryEmail: row.assigned_delivery_email || '',
        assignedDeliveryName: row.assigned_delivery_name || '',
        paymentMethod: row.payment_method,
        paymentStatus: row.payment_status,
        totalInr: Number(row.total_inr ?? 0),
        summary: `${row.address_line} (${row.distance_km} km)`,
        items: (Array.isArray(itemRows) ? itemRows : []).map((it) => ({
          name: it.product_name,
          quantity: it.quantity,
          lineTotalInr: Number(it.line_total_inr ?? 0),
        })),
        qrToken: expectedToken,
        qrVerifyUrl: deliveryQrVerifyUrl,
        dispatchQrToken,
        dispatchQrVerifyUrl,
        verifiedAt: row.delivery_verified_at || null,
        createdAt: row.created_at,
      },
    };
  }

  if (kind === 'doctor') {
    let rows;
    try {
      rows = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `doctor_bookings?booking_number=eq.${encodeURIComponent(cleanRef)}&limit=1`,
      });
    } catch (err) {
      return {
        ok: false,
        response: errorResponse(sanitizePublicError(err, 'Unable to look up consultation booking.'), 502),
      };
    }

    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || normalizeVerifyName(row.patient_name) !== cleanName) {
      return {
        ok: false,
        response: errorResponse('No matching doctor consultation found for that Name and Booking ID.', 404),
      };
    }

    if (token) {
      const tokenOk = await verifyQrVerificationToken({
        providedToken: token,
        storedToken: row.qr_token || '',
        kind: 'doctor',
        refNumber: row.booking_number,
        customerName: row.patient_name,
        env,
      });
      if (!tokenOk) {
        return { ok: false, response: errorResponse('QR verification token mismatch.', 403) };
      }
    }

    const [docRows, slotRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `doctors?id=eq.${encodeURIComponent(row.doctor_id)}&select=full_name,specialty&limit=1`,
      }).catch(() => []),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `doctor_slots?id=eq.${encodeURIComponent(row.slot_id)}&select=slot_date,slot_time&limit=1`,
      }).catch(() => []),
    ]);
    const doc = Array.isArray(docRows) ? docRows[0] : null;
    const slot = Array.isArray(slotRows) ? slotRows[0] : null;
    const expectedToken =
      row.qr_token ||
      (await createQrVerificationToken({
        kind: 'doctor',
        refNumber: row.booking_number,
        customerName: row.patient_name,
        env,
      }));

    return {
      ok: true,
      cfg,
      kind,
      row,
      record: {
        type: 'doctor',
        typeLabel: 'Doctor Consultancy',
        id: row.id,
        refNumber: row.booking_number,
        customerName: row.patient_name,
        customerPhone: row.patient_phone,
        status: row.booking_status,
        isDone: row.booking_status === 'completed',
        paymentMethod: row.payment_method,
        paymentStatus: row.payment_status,
        totalInr: Number(row.fee_inr ?? 0),
        summary: `${doc?.full_name || 'Specialist Doctor'}${
          doc?.specialty ? ` (${doc.specialty})` : ''
        } — ${slot?.slot_date || ''} ${slot?.slot_time || ''}`.trim(),
        slotDate: slot?.slot_date || '',
        slotTime: slot?.slot_time || '',
        qrToken: expectedToken,
        qrVerifyUrl: buildQrScanUrl({
          origin,
          kind: 'doctor',
          refNumber: row.booking_number,
          customerName: row.patient_name,
          token: expectedToken,
        }),
        verifiedAt: row.verified_at || null,
        createdAt: row.created_at,
      },
    };
  }

  if (kind === 'lab_test') {
    let rows;
    try {
      rows = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `lab_test_bookings?booking_number=eq.${encodeURIComponent(cleanRef)}&limit=1`,
      });
    } catch (err) {
      return {
        ok: false,
        response: errorResponse(sanitizePublicError(err, 'Unable to look up lab test booking.'), 502),
      };
    }

    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row || normalizeVerifyName(row.patient_name) !== cleanName) {
      return {
        ok: false,
        response: errorResponse('No matching lab test booking found for that Name and Booking ID.', 404),
      };
    }

    if (token) {
      const tokenOk = await verifyQrVerificationToken({
        providedToken: token,
        storedToken: row.qr_token || '',
        kind: 'lab_test',
        refNumber: row.booking_number,
        customerName: row.patient_name,
        env,
      });
      if (!tokenOk) {
        return { ok: false, response: errorResponse('QR verification token mismatch.', 403) };
      }
    }

    const [testRows, slotRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `lab_tests?id=eq.${encodeURIComponent(row.lab_test_id)}&select=name,sample_type&limit=1`,
      }).catch(() => []),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `lab_test_slots?id=eq.${encodeURIComponent(row.slot_id)}&select=slot_date,slot_time&limit=1`,
      }).catch(() => []),
    ]);
    const test = Array.isArray(testRows) ? testRows[0] : null;
    const slot = Array.isArray(slotRows) ? slotRows[0] : null;
    const expectedToken =
      row.qr_token ||
      (await createQrVerificationToken({
        kind: 'lab_test',
        refNumber: row.booking_number,
        customerName: row.patient_name,
        env,
      }));

    return {
      ok: true,
      cfg,
      kind,
      row,
      record: {
        type: 'lab_test',
        typeLabel: 'Lab Test Booking',
        id: row.id,
        refNumber: row.booking_number,
        customerName: row.patient_name,
        customerPhone: row.patient_phone,
        status: row.booking_status,
        isDone: row.booking_status === 'completed',
        paymentMethod: row.payment_method,
        paymentStatus: row.payment_status,
        totalInr: Number(row.total_inr ?? 0),
        summary: `${test?.name || 'Lab Test'} — ${slot?.slot_date || ''} ${slot?.slot_time || ''} (${
          row.collection_mode === 'home_collection' ? 'Home Sample Collection' : 'Lab Visit'
        })`.trim(),
        slotDate: slot?.slot_date || '',
        slotTime: slot?.slot_time || '',
        qrToken: expectedToken,
        qrVerifyUrl: buildQrScanUrl({
          origin,
          kind: 'lab_test',
          refNumber: row.booking_number,
          customerName: row.patient_name,
          token: expectedToken,
        }),
        verifiedAt: row.verified_at || null,
        createdAt: row.created_at,
      },
    };
  }

  if (kind === 'physiotherapy') {
    let physioRows;
    try {
      physioRows = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `physiotherapy_bookings?booking_number=eq.${encodeURIComponent(cleanRef)}&limit=1`,
      });
    } catch (err) {
      return {
        ok: false,
        response: errorResponse(sanitizePublicError(err, 'Unable to look up physiotherapy booking.'), 502),
      };
    }

    const physioRow = Array.isArray(physioRows) ? physioRows[0] : null;
    if (!physioRow || normalizeVerifyName(physioRow.patient_name) !== cleanName) {
      return {
        ok: false,
        response: errorResponse('No matching physiotherapy booking found for that Name and Booking ID.', 404),
      };
    }

    if (token) {
      const tokenOk = await verifyQrVerificationToken({
        providedToken: token,
        storedToken: physioRow.qr_token || '',
        kind: 'physiotherapy',
        refNumber: physioRow.booking_number,
        customerName: physioRow.patient_name,
        env,
      });
      if (!tokenOk) {
        return { ok: false, response: errorResponse('QR verification token mismatch.', 403) };
      }
    }

    const [serviceRows, physioSlotRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `physiotherapy_services?id=eq.${encodeURIComponent(
          physioRow.physiotherapy_service_id
        )}&select=name,therapist_name,session_duration&limit=1`,
      }).catch(() => []),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `physiotherapy_slots?id=eq.${encodeURIComponent(physioRow.slot_id)}&select=slot_date,slot_time&limit=1`,
      }).catch(() => []),
    ]);
    const physioService = Array.isArray(serviceRows) ? serviceRows[0] : null;
    const physioSlot = Array.isArray(physioSlotRows) ? physioSlotRows[0] : null;
    const expectedPhysioToken =
      physioRow.qr_token ||
      (await createQrVerificationToken({
        kind: 'physiotherapy',
        refNumber: physioRow.booking_number,
        customerName: physioRow.patient_name,
        env,
      }));

    return {
      ok: true,
      cfg,
      kind: 'physiotherapy',
      row: physioRow,
      record: {
        type: 'physiotherapy',
        typeLabel: 'Physiotherapy Session',
        id: physioRow.id,
        refNumber: physioRow.booking_number,
        customerName: physioRow.patient_name,
        customerPhone: physioRow.patient_phone,
        status: physioRow.booking_status,
        isDone: physioRow.booking_status === 'completed',
        paymentMethod: physioRow.payment_method,
        paymentStatus: physioRow.payment_status,
        totalInr: Number(physioRow.total_inr ?? 0),
        summary: `${physioService?.name || 'Physiotherapy Session'} — ${physioSlot?.slot_date || ''} ${
          physioSlot?.slot_time || ''
        } (${physioRow.visit_mode === 'home_visit' ? 'Home Visit' : 'In-Clinic Visit'})`.trim(),
        slotDate: physioSlot?.slot_date || '',
        slotTime: physioSlot?.slot_time || '',
        qrToken: expectedPhysioToken,
        qrVerifyUrl: buildQrScanUrl({
          origin,
          kind: 'physiotherapy',
          refNumber: physioRow.booking_number,
          customerName: physioRow.patient_name,
          token: expectedPhysioToken,
        }),
        verifiedAt: physioRow.verified_at || null,
        createdAt: physioRow.created_at,
      },
    };
  }

  // kind === 'vaccination'
  let vacRows;
  try {
    vacRows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `vaccination_bookings?booking_number=eq.${encodeURIComponent(cleanRef)}&limit=1`,
    });
  } catch (err) {
    return {
      ok: false,
      response: errorResponse(sanitizePublicError(err, 'Unable to look up vaccination booking.'), 502),
    };
  }

  const vacRow = Array.isArray(vacRows) ? vacRows[0] : null;
  if (!vacRow || normalizeVerifyName(vacRow.patient_name) !== cleanName) {
    return {
      ok: false,
      response: errorResponse('No matching vaccination booking found for that Name and Booking ID.', 404),
    };
  }

  if (token) {
    const tokenOk = await verifyQrVerificationToken({
      providedToken: token,
      storedToken: vacRow.qr_token || '',
      kind: 'vaccination',
      refNumber: vacRow.booking_number,
      customerName: vacRow.patient_name,
      env,
    });
    if (!tokenOk) {
      return { ok: false, response: errorResponse('QR verification token mismatch.', 403) };
    }
  }

  const [vacServiceRows, vacSlotRows] = await Promise.all([
    supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `vaccination_services?id=eq.${encodeURIComponent(
        vacRow.vaccination_service_id
      )}&select=name,age_group,dose_info&limit=1`,
    }).catch(() => []),
    supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `vaccination_slots?id=eq.${encodeURIComponent(vacRow.slot_id)}&select=slot_date,slot_time&limit=1`,
    }).catch(() => []),
  ]);
  const vacService = Array.isArray(vacServiceRows) ? vacServiceRows[0] : null;
  const vacSlot = Array.isArray(vacSlotRows) ? vacSlotRows[0] : null;
  const expectedVacToken =
    vacRow.qr_token ||
    (await createQrVerificationToken({
      kind: 'vaccination',
      refNumber: vacRow.booking_number,
      customerName: vacRow.patient_name,
      env,
    }));

  return {
    ok: true,
    cfg,
    kind: 'vaccination',
    row: vacRow,
    record: {
      type: 'vaccination',
      typeLabel: 'Vaccination Appointment',
      id: vacRow.id,
      refNumber: vacRow.booking_number,
      customerName: vacRow.patient_name,
      customerPhone: vacRow.patient_phone,
      status: vacRow.booking_status,
      isDone: vacRow.booking_status === 'completed',
      paymentMethod: vacRow.payment_method,
      paymentStatus: vacRow.payment_status,
      totalInr: Number(vacRow.total_inr ?? 0),
      summary: `${vacService?.name || 'Vaccination'} — ${vacSlot?.slot_date || ''} ${
        vacSlot?.slot_time || ''
      } (${vacRow.visit_mode === 'home_visit' ? 'Home Visit' : 'In-Clinic Visit'})`.trim(),
      slotDate: vacSlot?.slot_date || '',
      slotTime: vacSlot?.slot_time || '',
      qrToken: expectedVacToken,
      qrVerifyUrl: buildQrScanUrl({
        origin,
        kind: 'vaccination',
        refNumber: vacRow.booking_number,
        customerName: vacRow.patient_name,
        token: expectedVacToken,
      }),
      verifiedAt: vacRow.verified_at || null,
      createdAt: vacRow.created_at,
    },
  };
}

async function requireQrScannerAuthorization(request, env) {
  const dbResolved = resolveDatabase(env);
  if (!dbResolved.ok) {
    return { ok: false, response: dbResolved.response };
  }
  const db = dbResolved.db;
  await ensureSchema(db);

  const adminLookup = await getActiveAdminSession(request, db, env);
  if (adminLookup.session) {
    return {
      ok: true,
      actor: {
        type: 'admin',
        email: adminLookup.session.admin.email,
        fullName: adminLookup.session.admin.full_name || 'Medicsys Admin',
        role: 'admin',
      },
    };
  }

  const userSession = await getActiveSession(request, db, env);
  if (!userSession) {
    return {
      ok: false,
      response: errorResponse(
        'Sign in with an authorized delivery account to use QR Verification & Delivery.',
        401
      ),
    };
  }

  const access = await resolveDeliveryStaffAccess(userSession.user.email, env);
  if (!access.canScanQr) {
    return {
      ok: false,
      response: errorResponse(
        'Access denied. Only authorized delivery staff can access the QR Verification & Delivery Desk.',
        403
      ),
    };
  }

  return {
    ok: true,
    actor: {
      type: 'delivery_staff',
      email: userSession.user.email,
      fullName: userSession.user.full_name || userSession.user.email,
      role: access.deliveryRole || 'delivery_partner',
    },
  };
}

async function resolveOptionalUserSession(request, env) {
  const dbResolved = resolveDatabase(env);
  if (!dbResolved.ok) return null;
  try {
    await ensureSchema(dbResolved.db);
    return await getActiveSession(request, dbResolved.db, env);
  } catch {
    return null;
  }
}

async function handleCreatePrescription(request, env) {
  const writeCheck = requireSupabaseWriteOrError(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const contentType = String(request.headers.get('Content-Type') || '').toLowerCase();
  if (!contentType.includes('multipart/form-data')) {
    return errorResponse('Please upload a prescription image using the prescription form.', 400);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return errorResponse('Unable to read uploaded prescription form.', 400);
  }

  const fields = {};
  let imageFile = null;
  for (const [key, val] of form.entries()) {
    if (val && typeof val === 'object' && typeof val.arrayBuffer === 'function') {
      if (key === 'prescriptionImage' || key === 'imageFile' || key === 'image') {
        imageFile = val;
      }
    } else {
      fields[key] = typeof val === 'string' ? val : String(val);
    }
  }

  const patient = validatePatientDetails(fields);
  if (!patient.ok) return patient.response;

  const fulfillmentType = fields.fulfillmentType === 'delivery' ? 'delivery' : 'pickup';
  let validatedVillage = DELIVERY_CONFIG.allowedVillage;
  let validatedAddress = `Store Counter Pickup — ${DELIVERY_CONFIG.storeAddress}`;
  let validatedDistanceKm = 0;

  if (fulfillmentType === 'delivery') {
    const cleanVillage = normalizeFullName(fields.villageName || DELIVERY_CONFIG.allowedVillage);
    if (cleanVillage.toLowerCase() !== DELIVERY_CONFIG.allowedVillage.toLowerCase()) {
      return errorResponse(
        `Home delivery is available exclusively in ${DELIVERY_CONFIG.allowedVillage} village. Choose Store Pickup for other locations.`,
        400
      );
    }
    const cleanAddress = typeof fields.addressLine === 'string' ? fields.addressLine.trim().slice(0, 220) : '';
    if (cleanAddress.length < 5) {
      return errorResponse('Please enter your complete house / street address in Satanpur.', 400);
    }
    const rawDist = fields.distanceKm !== undefined && fields.distanceKm !== '' ? Number(fields.distanceKm) : 1;
    if (!Number.isFinite(rawDist) || rawDist <= 0 || rawDist > DELIVERY_CONFIG.maxDistanceKm) {
      return errorResponse(
        `Delivery distance must be between 0.1 km and ${DELIVERY_CONFIG.maxDistanceKm} km in Satanpur.`,
        400
      );
    }
    validatedAddress = cleanAddress;
    validatedDistanceKm = Math.round(rawDist * 100) / 100;
  }

  if (!imageFile || imageFile.size <= 0) {
    return errorResponse('Please attach a clear photo or scan of your prescription.', 400);
  }

  const referenceNumber = generateBookingNumber('RX');
  const session = await resolveOptionalUserSession(request, env);
  const userId = session?.user?.id || '';
  const cleanNotes = typeof fields.notes === 'string' ? fields.notes.trim().slice(0, 500) : '';

  let uploaded;
  try {
    // Strictly upload prescriptions ONLY to the private medicsys-prescriptions bucket
    // and disallow SVG files (never fall back to public catalog bucket).
    uploaded = await uploadImageToSupabaseBucket({
      url: cfg.url,
      secretKey: cfg.secretKey,
      bucket: SUPABASE_PRESCRIPTIONS_BUCKET,
      folder: 'prescriptions',
      slugHint: referenceNumber,
      file: imageFile,
      allowSvg: false,
    });
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase();
    if (err?.status === 404 || msg.includes('bucket') || msg.includes('not found')) {
      return errorResponse(
        'Secure prescription storage is not initialized yet. Please contact our 24 x 7 support team.',
        503
      );
    }
    return errorResponse(sanitizePublicError(err, 'Unable to upload prescription image.'), err.status || 502);
  }

  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'prescriptions',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        reference_number: referenceNumber,
        user_id: userId,
        patient_name: patient.cleanName,
        patient_phone: patient.cleanPhone,
        patient_email: patient.cleanEmail,
        fulfillment_type: fulfillmentType,
        village_name: validatedVillage,
        address_line: validatedAddress,
        distance_km: validatedDistanceKm,
        notes: cleanNotes,
        image_bucket: uploaded.bucket,
        image_path: uploaded.objectPath,
        image_url: uploaded.bucket === SUPABASE_CATALOG_BUCKET ? uploaded.publicUrl : '',
        status: 'submitted',
      },
    });
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    return jsonResponse(
      {
        ok: true,
        prescription: serializePrescriptionRow(row),
      },
      201
    );
  } catch (err) {
    await deleteImageFromSupabaseBucket({
      url: cfg.url,
      secretKey: cfg.secretKey,
      bucket: uploaded.bucket,
      objectPath: uploaded.objectPath,
    });
    if (isMissingRelationError(err)) {
      return errorResponse(
        'Prescription service is not initialized yet. Please contact our 24 x 7 support team.',
        503
      );
    }
    return errorResponse(sanitizePublicError(err, 'Unable to submit prescription.'), 502);
  }
}

async function handleGetMyPrescriptions(request, env, url = null) {
  const dbResolved = resolveDatabase(env);
  if (!dbResolved.ok) return dbResolved.response;
  await ensureSchema(dbResolved.db);

  const session = await getActiveSession(request, dbResolved.db, env);
  if (!session) {
    return errorResponse('Please sign in to view your submitted prescriptions.', 401);
  }

  const { limit, offset } = parsePaginationParams(url?.searchParams, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: MAX_CATALOG_PAGE_SIZE,
  });

  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasWriteAccess) {
    return jsonResponse({
      ok: true,
      tablesReady: false,
      prescriptions: [],
      total: 0,
      offset,
      limit,
      hasMore: false,
    });
  }

  try {
    // Strictly scope prescriptions by authenticated user_id to prevent email-claim IDOR
    const filter = `or=(user_id.eq.${encodeURIComponent(session.user.id)})`;
    const page = await supabasePagedRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `prescriptions?${filter}&order=created_at.desc&limit=${limit}&offset=${offset}`,
    });
    const prescriptions = page.rows.map(serializePrescriptionRow);
    const total = page.hasExactCount ? page.total : offset + prescriptions.length;
    const hasMore = page.hasExactCount
      ? offset + prescriptions.length < total
      : prescriptions.length >= limit;
    return jsonResponse({
      ok: true,
      tablesReady: true,
      prescriptions,
      total,
      offset,
      limit,
      hasMore,
    });
  } catch (err) {
    if (isMissingRelationError(err)) {
      return jsonResponse({
        ok: true,
        tablesReady: false,
        prescriptions: [],
        total: 0,
        offset,
        limit,
        hasMore: false,
      });
    }
    return errorResponse(sanitizePublicError(err, 'Unable to fetch your prescriptions.'), 502);
  }
}

async function handleGetMyPrescriptionImage(request, prescriptionId, env) {
  if (!UUID_REGEX.test(prescriptionId)) {
    return errorResponse('Invalid prescription ID.', 400);
  }
  const dbResolved = resolveDatabase(env);
  if (!dbResolved.ok) return dbResolved.response;
  await ensureSchema(dbResolved.db);

  const session = await getActiveSession(request, dbResolved.db, env);
  if (!session) {
    return errorResponse('Please sign in to view your prescription image.', 401);
  }

  const writeCheck = requireSupabaseWriteOrError(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `prescriptions?id=eq.${encodeURIComponent(prescriptionId)}&select=id,user_id,patient_email,image_bucket,image_path&limit=1`,
  }).catch(() => []);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) {
    return errorResponse('Prescription not found.', 404);
  }

  const ownsById = Boolean(row.user_id && row.user_id === session.user.id);
  if (!ownsById) {
    return errorResponse('You are not authorized to view this prescription.', 403);
  }

  try {
    const obj = await fetchObjectFromSupabaseBucket({
      url: cfg.url,
      secretKey: cfg.secretKey,
      bucket: row.image_bucket || SUPABASE_PRESCRIPTIONS_BUCKET,
      objectPath: row.image_path,
    });
    return new Response(obj.body, {
      status: 200,
      headers: buildPrivateImageHeaders(obj.contentType),
    });
  } catch (err) {
    return errorResponse(sanitizePublicError(err, 'Unable to load prescription image.'), err.status || 502);
  }
}

function sanitizeQrRecordForDesk(record) {
  if (!record || typeof record !== 'object') return record;
  const {
    qrToken: _omitQrToken,
    qrVerifyUrl: _omitQrVerifyUrl,
    dispatchQrToken: _omitDispatchQrToken,
    dispatchQrVerifyUrl: _omitDispatchQrVerifyUrl,
    ...safeRecord
  } = record;
  return safeRecord;
}

async function handleQrDeliveries(request, env, url = null) {
  const authCheck = await requireQrScannerAuthorization(request, env);
  if (!authCheck.ok) return authCheck.response;

  const writeCheck = requireSupabaseWriteOrError(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const { limit, offset } = parsePaginationParams(url?.searchParams, {
    defaultLimit: CATALOG_PAGE_SIZE,
    maxLimit: MAX_CATALOG_PAGE_SIZE,
  });
  const actorEmailLower = String(authCheck.actor.email || '').toLowerCase();
  const isStaff = authCheck.actor.type === 'delivery_staff';
  const staffFilter = isStaff && actorEmailLower
    ? `&or=(assigned_delivery_email.eq.${encodeURIComponent(actorEmailLower)},assigned_delivery_email.eq.)`
    : '';

  let orderPage = { rows: [], total: 0, hasExactCount: false };
  try {
    orderPage = await supabasePagedRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `orders?fulfillment_type=eq.delivery${staffFilter}&select=id,order_number,customer_name,customer_phone,fulfillment_type,payment_method,payment_status,village_name,address_line,landmark,distance_km,total_inr,order_status,assigned_delivery_email,assigned_delivery_name,delivery_verified_at,delivery_verified_by,created_at&order=created_at.desc&limit=${limit}&offset=${offset}`,
    });
  } catch (err) {
    if (isMissingColumnError(err)) {
      orderPage = await supabasePagedRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `orders?fulfillment_type=eq.delivery&select=id,order_number,customer_name,customer_phone,fulfillment_type,payment_method,payment_status,village_name,address_line,landmark,distance_km,total_inr,order_status,created_at&order=created_at.desc&limit=${limit}&offset=${offset}`,
      }).catch(() => ({ rows: [], total: 0, hasExactCount: false }));
    } else if (!isMissingRelationError(err)) {
      return errorResponse(sanitizePublicError(err, 'Unable to load delivery orders.'), 502);
    }
  }

  const filteredRows = orderPage.rows
    .filter((row) => {
      if (!isStaff) return true;
      const assigned = String(row.assigned_delivery_email || '').trim().toLowerCase();
      return !assigned || assigned === actorEmailLower;
    })
    .slice(0, limit);

  const deliveries = filteredRows.map((row) => ({
    id: row.id,
    orderNumber: row.order_number,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    villageName: row.village_name || 'Satanpur',
    addressLine: row.address_line || '',
    landmark: row.landmark || '',
    distanceKm: Number(row.distance_km ?? 0),
    totalInr: Number(row.total_inr ?? 0),
    orderStatus: row.order_status || 'placed',
    assignedDeliveryEmail: row.assigned_delivery_email || '',
    assignedDeliveryName: row.assigned_delivery_name || '',
    assignedToMe: Boolean(
      actorEmailLower && String(row.assigned_delivery_email || '').toLowerCase() === actorEmailLower
    ),
    deliveryVerifiedAt: row.delivery_verified_at || null,
    deliveryVerifiedBy: row.delivery_verified_by || '',
    createdAt: row.created_at,
  }));

  const total = orderPage.hasExactCount ? orderPage.total : offset + deliveries.length;
  const hasMore = orderPage.hasExactCount
    ? offset + orderPage.rows.length < total
    : orderPage.rows.length >= limit;

  return jsonResponse({
    ok: true,
    actor: authCheck.actor,
    deliveries,
    total,
    offset,
    limit,
    hasMore,
  });
}

async function handleQrLookup(request, env) {
  const authCheck = await requireQrScannerAuthorization(request, env);
  if (!authCheck.ok) return authCheck.response;

  const parsed = await parseJsonBody(request, 16 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const resolved = await resolveQrRecord({
    type: parsed.data.type,
    refNumber: parsed.data.refNumber || parsed.data.orderId || parsed.data.id,
    name: parsed.data.name || parsed.data.customerName,
    token: parsed.data.token || '',
    stage: parsed.data.stage || '',
    request,
    env,
  });
  if (!resolved.ok) return resolved.response;

  return jsonResponse({
    ok: true,
    actor: authCheck.actor,
    qrStage: resolved.qrStage || normalizeQrStage(parsed.data.stage),
    record: sanitizeQrRecordForDesk(resolved.record),
  });
}

async function handleQrComplete(request, env) {
  const authCheck = await requireQrScannerAuthorization(request, env);
  if (!authCheck.ok) return authCheck.response;

  const parsed = await parseJsonBody(request, 16 * 1024);
  if (!parsed.ok) return errorResponse(parsed.error, parsed.status);

  const resolved = await resolveQrRecord({
    type: parsed.data.type,
    refNumber: parsed.data.refNumber || parsed.data.orderId || parsed.data.id,
    name: parsed.data.name || parsed.data.customerName,
    token: parsed.data.token || '',
    stage: parsed.data.stage || '',
    request,
    env,
  });
  if (!resolved.ok) return resolved.response;

  const { cfg, kind, row, record, qrStage = 'delivery' } = resolved;
  const nowIso = new Date().toISOString();
  const actorEmail = authCheck.actor.email || '';
  const actorName = authCheck.actor.fullName || actorEmail;

  if (kind === 'order' && qrStage === 'dispatch') {
    if (record.isDone) {
      return jsonResponse({
        ok: true,
        alreadyCompleted: true,
        alreadyOutForDelivery: true,
        qrStage: 'dispatch',
        record: sanitizeQrRecordForDesk(record),
      });
    }
    if (row.order_status === 'cancelled') {
      return errorResponse('Cancelled orders cannot be marked out for delivery.', 400);
    }
    if (row.order_status === 'out_for_delivery') {
      const assignedEmail = String(row.assigned_delivery_email || '').trim().toLowerCase();
      if (
        assignedEmail &&
        actorEmail &&
        assignedEmail !== actorEmail.toLowerCase() &&
        authCheck.actor.type === 'delivery_staff'
      ) {
        return errorResponse(
          `This order is already out for delivery with ${row.assigned_delivery_name || row.assigned_delivery_email}.`,
          409
        );
      }
      if (!assignedEmail && actorEmail) {
        await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.secretKey,
          path: `orders?id=eq.${encodeURIComponent(row.id)}`,
          method: 'PATCH',
          body: {
            assigned_delivery_email: actorEmail,
            assigned_delivery_name: actorName,
          },
        }).catch(() => {});
      }
      return jsonResponse({
        ok: true,
        alreadyCompleted: false,
        alreadyOutForDelivery: true,
        qrStage: 'dispatch',
        record: sanitizeQrRecordForDesk({
          ...record,
          assignedDeliveryEmail: row.assigned_delivery_email || actorEmail,
          assignedDeliveryName: row.assigned_delivery_name || actorName,
        }),
      });
    }

    const dispatchPatch = { order_status: 'out_for_delivery' };
    if (actorEmail) {
      dispatchPatch.assigned_delivery_email = actorEmail;
      dispatchPatch.assigned_delivery_name = actorName;
    }

    try {
      await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `orders?id=eq.${encodeURIComponent(row.id)}`,
        method: 'PATCH',
        body: dispatchPatch,
      });
    } catch (err) {
      if (isMissingColumnError(err)) {
        try {
          await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.secretKey,
            path: `orders?id=eq.${encodeURIComponent(row.id)}`,
            method: 'PATCH',
            body: { order_status: 'out_for_delivery' },
          });
        } catch (err2) {
          return errorResponse(sanitizePublicError(err2, 'Unable to mark order out for delivery.'), 502);
        }
      } else {
        return errorResponse(sanitizePublicError(err, 'Unable to mark order out for delivery.'), 502);
      }
    }

    return jsonResponse({
      ok: true,
      alreadyCompleted: false,
      alreadyOutForDelivery: false,
      qrStage: 'dispatch',
      record: sanitizeQrRecordForDesk({
        ...record,
        status: 'out_for_delivery',
        isOutForDelivery: true,
        isDone: false,
        assignedDeliveryEmail: dispatchPatch.assigned_delivery_email || record.assignedDeliveryEmail || '',
        assignedDeliveryName: dispatchPatch.assigned_delivery_name || record.assignedDeliveryName || '',
      }),
    });
  }

  if (kind === 'order' && row.order_status === 'cancelled') {
    return errorResponse('Cancelled orders cannot be marked as delivered.', 400);
  }

  if (record.isDone) {
    return jsonResponse({
      ok: true,
      alreadyCompleted: true,
      qrStage: 'delivery',
      record: sanitizeQrRecordForDesk(record),
    });
  }

  if (kind === 'order') {
    try {
      await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `orders?id=eq.${encodeURIComponent(row.id)}`,
        method: 'PATCH',
        body: {
          order_status: 'completed',
          delivery_verified_at: nowIso,
          delivery_verified_by: actorEmail,
        },
      });
    } catch (err) {
      if (isMissingColumnError(err)) {
        try {
          await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.secretKey,
            path: `orders?id=eq.${encodeURIComponent(row.id)}`,
            method: 'PATCH',
            body: {
              order_status: 'completed',
              delivery_verified_at: nowIso,
            },
          });
        } catch (err2) {
          if (isMissingColumnError(err2)) {
            await supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.secretKey,
              path: `orders?id=eq.${encodeURIComponent(row.id)}`,
              method: 'PATCH',
              body: { order_status: 'completed' },
            });
          } else {
            return errorResponse(sanitizePublicError(err2, 'Unable to mark order delivery as done.'), 502);
          }
        }
      } else {
        return errorResponse(sanitizePublicError(err, 'Unable to mark order delivery as done.'), 502);
      }
    }
  } else {
    const bookingTableMap = {
      doctor: { table: 'doctor_bookings', errMsg: 'Unable to mark consultation as completed.' },
      lab_test: { table: 'lab_test_bookings', errMsg: 'Unable to mark lab test as completed.' },
      physiotherapy: { table: 'physiotherapy_bookings', errMsg: 'Unable to mark physiotherapy session as completed.' },
      vaccination: { table: 'vaccination_bookings', errMsg: 'Unable to mark vaccination appointment as completed.' },
    };
    const meta = bookingTableMap[kind] || bookingTableMap.lab_test;
    try {
      await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `${meta.table}?id=eq.${encodeURIComponent(row.id)}`,
        method: 'PATCH',
        body: {
          booking_status: 'completed',
          verified_at: nowIso,
          verified_by: actorEmail,
        },
      });
    } catch (err) {
      if (isMissingColumnError(err)) {
        await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.secretKey,
          path: `${meta.table}?id=eq.${encodeURIComponent(row.id)}`,
          method: 'PATCH',
          body: {
            booking_status: 'completed',
            verified_at: nowIso,
          },
        });
      } else {
        return errorResponse(sanitizePublicError(err, meta.errMsg), 502);
      }
    }
  }

  return jsonResponse({
    ok: true,
    alreadyCompleted: false,
    qrStage: 'delivery',
    record: sanitizeQrRecordForDesk({
      ...record,
      status: 'completed',
      isOutForDelivery: false,
      isDone: true,
      verifiedAt: nowIso,
      verifiedBy: actorEmail,
    }),
  });
}

/**
 * Dispatch Doctor Consultancy, Lab Tests, Prescriptions, and QR Verification API routes.
 */
export async function handleServicesAndQrApi(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (
    method !== 'GET' &&
    method !== 'HEAD' &&
    (pathname.startsWith('/api/consultations') ||
      pathname.startsWith('/api/lab-tests') ||
      pathname.startsWith('/api/physiotherapy') ||
      pathname.startsWith('/api/vaccination') ||
      pathname.startsWith('/api/prescriptions') ||
      pathname.startsWith('/api/qr/'))
  ) {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return errorResponse(originCheck.error, 403);
    }

    const dbCheck = resolveDatabase(env);
    if (dbCheck.ok) {
      const clientIp = getClientIp(request) || 'unknown';
      const isRxOrQr = pathname.startsWith('/api/prescriptions') || pathname.startsWith('/api/qr/');
      const rate = await checkRateLimit(dbCheck.db, {
        key: `ip:${isRxOrQr ? 'svc_sensitive' : 'svc_book'}:${clientIp}`,
        limit: isRxOrQr ? 40 : 60,
        windowSeconds: 60,
        blockSeconds: 180,
      });
      if (!rate.allowed) {
        return errorResponse(
          'Too many requests. Please wait a moment and try again.',
          429,
          {},
          { 'Retry-After': String(rate.retryAfterSeconds) }
        );
      }
    }
  }

  if (pathname === '/api/consultations' && method === 'GET') {
    return handleGetConsultations(env, request, url);
  }
  if (pathname === '/api/consultations/razorpay/order' && method === 'POST') {
    return handleConsultationRazorpayOrder(request, env);
  }
  if (pathname === '/api/consultations/book' && method === 'POST') {
    const res = await handleBookConsultation(request, env);
    if (res.status < 400) invalidateServicesCaches();
    return res;
  }

  if (pathname === '/api/lab-tests' && method === 'GET') {
    return handleGetLabTests(env, request, url);
  }
  if (pathname === '/api/lab-tests/razorpay/order' && method === 'POST') {
    return handleLabTestRazorpayOrder(request, env);
  }
  if (pathname === '/api/lab-tests/book' && method === 'POST') {
    const res = await handleBookLabTest(request, env);
    if (res.status < 400) invalidateServicesCaches();
    return res;
  }

  if (pathname === '/api/physiotherapy' && method === 'GET') {
    return handleGetPhysiotherapy(env, request, url);
  }
  if (pathname === '/api/physiotherapy/razorpay/order' && method === 'POST') {
    return handlePhysioRazorpayOrder(request, env);
  }
  if (pathname === '/api/physiotherapy/book' && method === 'POST') {
    const res = await handleBookPhysiotherapy(request, env);
    if (res.status < 400) invalidateServicesCaches();
    return res;
  }

  if (pathname === '/api/vaccination' && method === 'GET') {
    return handleGetVaccination(env, request, url);
  }
  if (pathname === '/api/vaccination/razorpay/order' && method === 'POST') {
    return handleVaccinationRazorpayOrder(request, env);
  }
  if (pathname === '/api/vaccination/book' && method === 'POST') {
    const res = await handleBookVaccination(request, env);
    if (res.status < 400) invalidateServicesCaches();
    return res;
  }

  if (pathname === '/api/prescriptions' && method === 'POST') {
    return handleCreatePrescription(request, env);
  }
  if (pathname === '/api/prescriptions/my' && method === 'GET') {
    return handleGetMyPrescriptions(request, env, url);
  }
  if (pathname.startsWith('/api/prescriptions/') && pathname.endsWith('/image') && method === 'GET') {
    const prescriptionId = pathname.slice('/api/prescriptions/'.length, -'/image'.length);
    return handleGetMyPrescriptionImage(request, prescriptionId, env);
  }

  if (pathname === '/api/qr/deliveries' && method === 'GET') {
    return handleQrDeliveries(request, env, url);
  }
  if (pathname === '/api/qr/lookup' && method === 'POST') {
    return handleQrLookup(request, env);
  }
  if (pathname === '/api/qr/complete' && method === 'POST') {
    return handleQrComplete(request, env);
  }

  return null;
}
