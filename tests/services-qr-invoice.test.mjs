import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import worker from '../worker/index.js';
import { hashPassword } from '../worker/lib/crypto.js';
import { buildPaymentInvoicePdfBytes } from '../worker/lib/invoicePdf.js';
import { sendPaymentInvoiceEmail } from '../worker/lib/mailjet.js';
import { computeRazorpaySignature } from '../worker/lib/razorpay.js';

const MIGRATION_0001 = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const MIGRATION_0002 = readFileSync(
  new URL('../migrations/0002_admin_portal.sql', import.meta.url),
  'utf8'
);

function createTestD1Database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);

  const wrap = (sql, params = []) => ({
    bind: (...p) => wrap(sql, p),
    first: async (col) => {
      const row = sqlite.prepare(sql).get(...params) ?? null;
      return row ? (col ? row[col] : row) : null;
    },
    all: async () => ({ success: true, results: sqlite.prepare(sql).all(...params), meta: { changes: 0 } }),
    run: async () => ({ success: true, results: [], meta: { changes: sqlite.prepare(sql).run(...params).changes ?? 0 } }),
  });

  return {
    prepare: (sql) => wrap(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

async function seedAdmin(db) {
  const id = crypto.randomUUID();
  const hash = await hashPassword('AdminStrongPass!99');
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO admins (id, full_name, email, password_hash, role, is_active, failed_login_attempts, created_at, updated_at)
       VALUES (?, 'Raju Kumar', 'admin@medicsyspharmacy.in', ?, 'admin', 1, 0, ?, ?)`
    )
    .bind(id, hash, now, now)
    .run();
}

async function callWorker(env, path, { method = 'GET', body, cookie = '' } = {}) {
  const headers = new Headers();
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  if (cookie) headers.set('Cookie', cookie);
  const req = new Request(`https://medicsyspharmacy.in${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const data = await res.json();
  return { response: res, data, setCookie: res.headers.get('Set-Cookie') };
}

test('Invoice PDF & Mailjet: generates valid PDF 1.4 invoice and emails from account@medicsyspharmacy.in', async () => {
  const pdfBytes = buildPaymentInvoicePdfBytes({
    invoiceType: 'Pharmacy Order',
    referenceNumber: 'MED-20261209-INVOICE1',
    customerName: 'Ramesh Kumar',
    customerEmail: 'ramesh@example.com',
    customerPhone: '+919876543210',
    razorpayPaymentId: 'pay_UnitInvoice123',
    razorpayOrderId: 'order_UnitInvoice123',
    fulfillmentSummary: 'Home Delivery - Ward 4, Satanpur (2 km)',
    items: [
      { name: 'Vitamin D3 60K', categoryName: 'Supplements', quantity: 2, unitPriceInr: 180, lineTotalInr: 360 },
    ],
    subtotalInr: 360,
    extraFeeLabel: 'Delivery Fee',
    extraFeeInr: 40,
    totalInr: 400,
    qrToken: 'MQR-TEST1234',
  });

  const pdfText = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.includes('MEDICSYS PHARMACY'));
  assert.ok(pdfText.includes('MED-20261209-INVOICE1'));
  assert.ok(pdfText.includes('Rs. 400.00'));
  assert.ok(pdfText.includes('xref'));
  assert.ok(pdfText.includes('%%EOF'));

  const originalFetch = globalThis.fetch;
  let capturedPayload = null;
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://api.mailjet.com/v3.1/send');
    capturedPayload = JSON.parse(init.body);
    return new Response(
      JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: 777 }] }] }),
      { status: 200 }
    );
  };

  try {
    const mailRes = await sendPaymentInvoiceEmail({
      toEmail: 'ramesh@example.com',
      toName: 'Ramesh Kumar',
      customerPhone: '+919876543210',
      invoiceType: 'Doctor Consultancy',
      referenceNumber: 'DOC-20261209-ABC001',
      razorpayPaymentId: 'pay_DocTest01',
      razorpayOrderId: 'order_DocTest01',
      items: [{ name: 'Dr. Ankit Verma Consultation', quantity: 1, unitPriceInr: 300, lineTotalInr: 300 }],
      subtotalInr: 300,
      extraFeeLabel: 'In-Clinic Visit',
      extraFeeInr: 0,
      totalInr: 300,
      fulfillmentSummary: 'Dr. Ankit Verma - 2026-12-10 10:00 AM',
      qrVerifyUrl: 'https://medicsyspharmacy.in/scan-qr?type=doctor&id=DOC-20261209-ABC001',
      qrToken: 'MQR-DOC123',
      env: {
        MAILJET_API_KEY: 'mj-key',
        MAILJET_SECRET_KEY: 'mj-sec',
      },
    });
    assert.equal(mailRes.ok, true);
    assert.equal(mailRes.fromEmail, 'account@medicsyspharmacy.in');
    assert.equal(capturedPayload.Messages[0].From.Email, 'account@medicsyspharmacy.in');
    assert.match(capturedPayload.Messages[0].HTMLPart, /Thank You, Ramesh Kumar/i);
    assert.equal(capturedPayload.Messages[0].Attachments[0].ContentType, 'application/pdf');
    assert.equal(capturedPayload.Messages[0].Attachments[0].Filename, 'Medicsys-Invoice-DOC-20261209-ABC001.pdf');
    const decodedPdf = Buffer.from(capturedPayload.Messages[0].Attachments[0].Base64Content, 'base64').toString('latin1');
    assert.ok(decodedPdf.startsWith('%PDF-1.4'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Doctor Consultancy, Lab Tests, single-booking slot blocking, Razorpay invoice, and QR completion flow', async () => {
  const db = createTestD1Database();
  await seedAdmin(db);

  const env = {
    DB: db,
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'unit-ts-sec',
    AUTH_SESSION_SECRET: 'unit-auth-hmac-secret-0123456789',
    MAILJET_API_KEY: 'unit-mj-key',
    MAILJET_SECRET_KEY: 'unit-mj-sec',
    supabase_url: 'https://demo-project.supabase.co',
    supabase_api: 'sb_publishable_demo_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_secret',
    razorpay_test_api: 'rzp_test_services_key',
    razorpay_test_secret: 'services_rzp_secret_1234',
  };

  const doctors = [];
  const doctorSlots = [];
  const doctorBookings = [];
  const labTests = [];
  const labSlots = [];
  const labBookings = [];
  const orders = [
    {
      id: '90000000-0000-4000-8000-000000000001',
      order_number: 'MED-20261209-DEL001',
      customer_name: 'Sita Devi',
      customer_phone: '+919876543211',
      fulfillment_type: 'delivery',
      address_line: 'Ward 2, Satanpur',
      distance_km: 2,
      payment_method: 'razorpay',
      payment_status: 'paid',
      total_inr: 240,
      order_status: 'placed',
      qr_token: '',
      delivery_verified_at: null,
      created_at: new Date().toISOString(),
    },
    {
      id: '90000000-0000-4000-8000-000000000002',
      order_number: 'MED-20261209-PCK001',
      customer_name: 'Sita Devi',
      customer_phone: '+919876543211',
      fulfillment_type: 'pickup',
      address_line: 'Store Counter Pickup',
      distance_km: 0,
      payment_method: 'offline',
      payment_status: 'pending',
      total_inr: 150,
      order_status: 'placed',
      created_at: new Date().toISOString(),
    },
  ];
  const rzpOrders = [];
  const sentEmails = [];

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || 'GET').toUpperCase();

    if (target.includes('turnstile')) {
      return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 });
    }
    if (target === 'https://api.mailjet.com/v3.1/send') {
      sentEmails.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: 888 }] }] }), { status: 200 });
    }
    if (target === 'https://api.razorpay.com/v1/orders' && method === 'POST') {
      const b = JSON.parse(init.body);
      const rzpOrder = {
        id: `order_Svc${rzpOrders.length + 1}`,
        amount: b.amount,
        currency: b.currency,
        receipt: b.receipt,
      };
      rzpOrders.push(rzpOrder);
      return new Response(JSON.stringify(rzpOrder), { status: 200 });
    }
    if (target.includes('/rest/v1/doctors')) {
      if (method === 'GET') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const rows = idMatch ? doctors.filter((d) => d.id === decodeURIComponent(idMatch[1])) : doctors;
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const b = JSON.parse(init.body);
        const row = { id: `11111111-1111-4111-8111-${String(doctors.length + 1).padStart(12, '0')}`, ...b, created_at: new Date().toISOString() };
        doctors.push(row);
        return new Response(JSON.stringify([row]), { status: 201 });
      }
    }
    if (target.includes('/rest/v1/doctor_slots')) {
      if (method === 'GET') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const rows = idMatch ? doctorSlots.filter((s) => s.id === decodeURIComponent(idMatch[1])) : doctorSlots;
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const arr = JSON.parse(init.body);
        const created = arr.map((item) => {
          const row = { id: `22222222-2222-4222-8222-${String(doctorSlots.length + 1).padStart(12, '0')}`, ...item, created_at: new Date().toISOString() };
          doctorSlots.push(row);
          return row;
        });
        return new Response(JSON.stringify(created), { status: 201 });
      }
      if (method === 'PATCH') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const requireUnbooked = target.includes('is_booked=eq.false');
        const b = JSON.parse(init.body);
        const slot = doctorSlots.find((s) => s.id === decodeURIComponent(idMatch[1]));
        if (!slot || (requireUnbooked && slot.is_booked)) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        Object.assign(slot, b);
        return new Response(JSON.stringify([slot]), { status: 200 });
      }
      if (method === 'DELETE') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const idx = doctorSlots.findIndex((s) => s.id === decodeURIComponent(idMatch[1]));
        if (idx >= 0) doctorSlots.splice(idx, 1);
        return new Response(null, { status: 204 });
      }
    }
    if (target.includes('/rest/v1/doctor_bookings')) {
      if (method === 'GET') {
        const refMatch = target.match(/booking_number=eq\.([^&]+)/);
        const rows = refMatch ? doctorBookings.filter((b) => b.booking_number === decodeURIComponent(refMatch[1])) : doctorBookings;
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const b = JSON.parse(init.body);
        const row = { id: `33333333-3333-4333-8333-${String(doctorBookings.length + 1).padStart(12, '0')}`, ...b, created_at: new Date().toISOString() };
        doctorBookings.push(row);
        return new Response(JSON.stringify([row]), { status: 201 });
      }
      if (method === 'PATCH') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const b = JSON.parse(init.body);
        const found = doctorBookings.find((x) => x.id === decodeURIComponent(idMatch[1]));
        if (found) Object.assign(found, b);
        return new Response(JSON.stringify(found ? [found] : []), { status: 200 });
      }
    }
    if (target.includes('/rest/v1/lab_tests')) {
      if (method === 'GET') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const rows = idMatch ? labTests.filter((t) => t.id === decodeURIComponent(idMatch[1])) : labTests;
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const b = JSON.parse(init.body);
        const row = { id: `44444444-4444-4444-8444-${String(labTests.length + 1).padStart(12, '0')}`, ...b, created_at: new Date().toISOString() };
        labTests.push(row);
        return new Response(JSON.stringify([row]), { status: 201 });
      }
    }
    if (target.includes('/rest/v1/lab_test_slots')) {
      if (method === 'GET') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const rows = idMatch ? labSlots.filter((s) => s.id === decodeURIComponent(idMatch[1])) : labSlots;
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const arr = JSON.parse(init.body);
        const created = arr.map((item) => {
          const row = { id: `55555555-5555-4555-8555-${String(labSlots.length + 1).padStart(12, '0')}`, ...item, created_at: new Date().toISOString() };
          labSlots.push(row);
          return row;
        });
        return new Response(JSON.stringify(created), { status: 201 });
      }
      if (method === 'PATCH') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const requireUnbooked = target.includes('is_booked=eq.false');
        const b = JSON.parse(init.body);
        const slot = labSlots.find((s) => s.id === decodeURIComponent(idMatch[1]));
        if (!slot || (requireUnbooked && slot.is_booked)) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        Object.assign(slot, b);
        return new Response(JSON.stringify([slot]), { status: 200 });
      }
    }
    if (target.includes('/rest/v1/lab_test_bookings')) {
      if (method === 'GET') {
        const refMatch = target.match(/booking_number=eq\.([^&]+)/);
        const rows = refMatch ? labBookings.filter((b) => b.booking_number === decodeURIComponent(refMatch[1])) : labBookings;
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'POST') {
        const b = JSON.parse(init.body);
        const row = { id: `66666666-6666-4666-8666-${String(labBookings.length + 1).padStart(12, '0')}`, ...b, created_at: new Date().toISOString() };
        labBookings.push(row);
        return new Response(JSON.stringify([row]), { status: 201 });
      }
      if (method === 'PATCH') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const b = JSON.parse(init.body);
        const found = labBookings.find((x) => x.id === decodeURIComponent(idMatch[1]));
        if (found) Object.assign(found, b);
        return new Response(JSON.stringify(found ? [found] : []), { status: 200 });
      }
    }
    if (target.includes('/rest/v1/orders')) {
      if (method === 'GET') {
        const numMatch = target.match(/order_number=eq\.([^&]+)/);
        const rows = numMatch ? orders.filter((o) => o.order_number === decodeURIComponent(numMatch[1])) : orders;
        return new Response(JSON.stringify(rows), { status: 200 });
      }
      if (method === 'PATCH') {
        const idMatch = target.match(/id=eq\.([^&]+)/);
        const b = JSON.parse(init.body);
        const found = orders.find((x) => x.id === decodeURIComponent(idMatch[1]));
        if (found) Object.assign(found, b);
        return new Response(JSON.stringify(found ? [found] : []), { status: 200 });
      }
    }
    if (target.includes('/rest/v1/order_items')) {
      return new Response(JSON.stringify([{ product_name: 'Vitamin D3', quantity: 1, line_total_inr: 200 }]), { status: 200 });
    }
    if (target.includes('/rest/v1/categories') || target.includes('/rest/v1/products')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }

    throw new Error(`Unexpected fetch: ${method} ${target}`);
  };

  try {
    // 1. Admin logs in, adds Doctor, and adds Daily Time Slots
    const login = await callWorker(env, '/api/admin/login', {
      method: 'POST',
      body: {
        email: 'admin@medicsyspharmacy.in',
        password: 'AdminStrongPass!99',
        turnstileToken: 'ok',
      },
    });
    assert.equal(login.response.status, 200);
    const adminCookie = (login.setCookie || '').split(';')[0];

    const addDoc = await callWorker(env, '/api/admin/doctors', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        fullName: 'Dr. Ankit Verma',
        specialty: 'General Physician',
        qualification: 'MBBS, MD',
        experienceYears: 9,
        consultationFeeInr: 350,
        serviceScope: 'both',
      },
    });
    assert.equal(addDoc.response.status, 201);
    const doctorId = addDoc.data.doctor.id;

    const addDocSlots = await callWorker(env, '/api/admin/doctors/slots', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        doctorId,
        slotDate: '2026-12-15',
        slotTimes: ['10:00 AM - 10:30 AM', '10:30 AM - 11:00 AM'],
      },
    });
    assert.equal(addDocSlots.response.status, 201);
    assert.equal(addDocSlots.data.slots.length, 2);
    const firstSlotId = addDocSlots.data.slots[0].id;

    // 2. Public consultation catalog shows doctor + unbooked slots
    const pubConsults = await callWorker(env, '/api/consultations');
    assert.equal(pubConsults.response.status, 200);
    assert.equal(pubConsults.data.doctors.length, 1);

    // 3. Patient 1 pays via Razorpay & books slot 1
    const docPayPayload = {
      doctorId,
      slotId: firstSlotId,
      consultationMode: 'clinic',
      patientName: 'Ramesh Kumar',
      patientPhone: '9876543210',
      patientEmail: 'ramesh@example.com',
      patientAge: 36,
    };
    const rzpDocInit = await callWorker(env, '/api/consultations/razorpay/order', {
      method: 'POST',
      body: docPayPayload,
    });
    assert.equal(rzpDocInit.response.status, 201);
    assert.equal(rzpDocInit.data.amount, 35000);

    const docSig = await computeRazorpaySignature({
      orderId: rzpDocInit.data.razorpayOrderId,
      paymentId: 'pay_DocConfirm01',
      keySecret: 'services_rzp_secret_1234',
    });

    const bookDoc1 = await callWorker(env, '/api/consultations/book', {
      method: 'POST',
      body: {
        ...docPayPayload,
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpDocInit.data.razorpayOrderId,
        razorpayPaymentId: 'pay_DocConfirm01',
        razorpaySignature: docSig,
        checkoutToken: rzpDocInit.data.checkoutToken,
      },
    });
    assert.equal(bookDoc1.response.status, 201);
    assert.equal(bookDoc1.data.booking.paymentStatus, 'paid');
    assert.equal(bookDoc1.data.emailNotification.sent, true);
    assert.equal(bookDoc1.data.emailNotification.fromEmail, 'account@medicsyspharmacy.in');
    assert.ok(bookDoc1.data.booking.qrToken.startsWith('MQR-'));

    // 4. Second patient trying to book the SAME slot is blocked (409 Conflict), and admin cannot delete booked slot!
    const bookDoc2Blocked = await callWorker(env, '/api/consultations/book', {
      method: 'POST',
      body: {
        doctorId,
        slotId: firstSlotId,
        patientName: 'Another Patient',
        patientPhone: '9876500000',
        paymentMethod: 'offline',
      },
    });
    assert.equal(bookDoc2Blocked.response.status, 409);

    const deleteBookedSlot = await callWorker(env, `/api/admin/doctors/slots/${firstSlotId}`, {
      method: 'DELETE',
      cookie: adminCookie,
    });
    assert.equal(deleteBookedSlot.response.status, 409);

    // 5. Admin adds Lab Test & Daily Slots, user books with Home Collection + Razorpay
    const addLab = await callWorker(env, '/api/admin/lab-tests', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        name: 'Complete Blood Count (CBC)',
        category: 'Blood Test',
        sampleType: 'Blood Sample',
        priceInr: 400,
        mrpInr: 500,
        doctorId,
      },
    });
    assert.equal(addLab.response.status, 201);
    const labTestId = addLab.data.labTest.id;

    const addLabSlot = await callWorker(env, '/api/admin/lab-tests/slots', {
      method: 'POST',
      cookie: adminCookie,
      body: {
        labTestId,
        doctorId,
        slotDate: '2026-12-15',
        slotTimes: ['08:00 AM - 08:30 AM'],
      },
    });
    assert.equal(addLabSlot.response.status, 201);
    const labSlotId = addLabSlot.data.slots[0].id;

    const labPayload = {
      labTestId,
      slotId: labSlotId,
      collectionMode: 'home_collection',
      villageName: 'Satanpur',
      addressLine: 'Ward 5, Near Temple, Satanpur',
      distanceKm: 2,
      patientName: 'Anjali Kumari',
      patientPhone: '9123456789',
      patientEmail: 'anjali@example.com',
    };
    const rzpLabInit = await callWorker(env, '/api/lab-tests/razorpay/order', {
      method: 'POST',
      body: labPayload,
    });
    assert.equal(rzpLabInit.response.status, 201);
    assert.equal(rzpLabInit.data.amount, 44000); // ₹400 test + ₹40 (2 km * ₹20)

    const labSig = await computeRazorpaySignature({
      orderId: rzpLabInit.data.razorpayOrderId,
      paymentId: 'pay_LabConfirm01',
      keySecret: 'services_rzp_secret_1234',
    });
    const bookLab = await callWorker(env, '/api/lab-tests/book', {
      method: 'POST',
      body: {
        ...labPayload,
        paymentMethod: 'razorpay',
        razorpayOrderId: rzpLabInit.data.razorpayOrderId,
        razorpayPaymentId: 'pay_LabConfirm01',
        razorpaySignature: labSig,
        checkoutToken: rzpLabInit.data.checkoutToken,
      },
    });
    assert.equal(bookLab.response.status, 201);
    assert.equal(bookLab.data.booking.totalInr, 440);
    assert.equal(bookLab.data.emailNotification.sent, true);
    assert.equal(sentEmails.length, 2);

    // Second user blocked on same lab slot
    const labDoubleBook = await callWorker(env, '/api/lab-tests/book', {
      method: 'POST',
      body: { ...labPayload, patientName: 'Late Patient', paymentMethod: 'offline' },
    });
    assert.equal(labDoubleBook.response.status, 409);

    // 6. QR Verification Flow: Delivery Order, Doctor Consultation, Lab Test
    const wrongNameQr = await callWorker(env, '/api/qr/lookup', {
      method: 'POST',
      body: { refNumber: 'MED-20261209-DEL001', name: 'Wrong Person' },
    });
    assert.equal(wrongNameQr.response.status, 404);

    const pickupQrRejected = await callWorker(env, '/api/qr/lookup', {
      method: 'POST',
      body: { refNumber: 'MED-20261209-PCK001', name: 'Sita Devi' },
    });
    assert.equal(pickupQrRejected.response.status, 400);

    const completeOrderQr = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      body: { type: 'order', refNumber: 'MED-20261209-DEL001', name: 'sita devi' },
    });
    assert.equal(completeOrderQr.response.status, 200);
    assert.equal(completeOrderQr.data.record.isDone, true);
    assert.equal(completeOrderQr.data.record.status, 'completed');

    const completeDocQr = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      body: {
        type: 'doctor',
        refNumber: bookDoc1.data.booking.bookingNumber,
        name: 'Ramesh Kumar',
        token: bookDoc1.data.booking.qrToken,
      },
    });
    assert.equal(completeDocQr.response.status, 200);
    assert.equal(completeDocQr.data.record.isDone, true);

    const completeLabQr = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      body: {
        type: 'lab_test',
        refNumber: bookLab.data.booking.bookingNumber,
        name: 'Anjali Kumari',
        token: bookLab.data.booking.qrToken,
      },
    });
    assert.equal(completeLabQr.response.status, 200);
    assert.equal(completeLabQr.data.record.isDone, true);

    // Idempotent second scan reports alreadyCompleted: true
    const secondLabScan = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      body: {
        type: 'lab_test',
        refNumber: bookLab.data.booking.bookingNumber,
        name: 'Anjali Kumari',
      },
    });
    assert.equal(secondLabScan.response.status, 200);
    assert.equal(secondLabScan.data.alreadyCompleted, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
