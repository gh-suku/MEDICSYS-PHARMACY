import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

import worker from '../worker/index.js';
import { navigationLinks } from '../src/data/siteData.js';
import { getRouteMeta } from '../src/seo/routeMeta.js';
import { hashAdminSessionToken, hashPassword, hashSessionToken } from '../worker/lib/crypto.js';
import { ADMIN_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from '../worker/lib/http.js';
import { computeRazorpaySignature, createCheckoutIntegrityToken } from '../worker/lib/razorpay.js';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATION_0001 = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const MIGRATION_0002 = readFileSync(new URL('../migrations/0002_admin_portal.sql', import.meta.url), 'utf8');

const DOC_ID = '11111111-1111-4111-8111-111111111111';
const VAC_ID = '66666666-6666-4666-8666-666666666667';
const VAC_SLOT_ID = '77777777-7777-4777-8777-777777777778';
const VAC_BOOKING_ID = '88888888-8888-4888-8888-888888888889';

function createTestD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);
  function wrap(sql, params = []) {
    return {
      bind(...next) {
        return wrap(sql, next);
      },
      async first(col) {
        const row = sqlite.prepare(sql).get(...params) ?? null;
        if (!row) return null;
        return col ? row[col] : row;
      },
      async all() {
        return { success: true, results: sqlite.prepare(sql).all(...params), meta: { changes: 0 } };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...params);
        return { success: true, results: [], meta: { changes: info.changes ?? 0 } };
      },
    };
  }
  return {
    sqlite,
    prepare: (sql) => wrap(sql),
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

function createEnv(db, overrides = {}) {
  return {
    DB: db,
    SUPABASE_URL: 'https://demo-proj.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_public_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_secret_key',
    AUTH_SESSION_SECRET: 'unit-vac-secret-0123456789abcdef',
    RAZORPAY_KEY_ID: 'rzp_test_vac123',
    RAZORPAY_KEY_SECRET: 'rzp_sec_vac123',
    MAILJET_API_KEY: 'mj-k',
    MAILJET_SECRET_KEY: 'mj-s',
    MAILJET_FROM_EMAIL: 'account@medicsyspharmacy.in',
    ASSETS: { async fetch() { return new Response('OK', { status: 200 }); } },
    ...overrides,
  };
}

async function seedAdminSession(db, env, email = 'admin@medicsyspharmacy.in') {
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 3600_000).toISOString();
  const pwHash = await hashPassword('AdminPass123!');
  db.sqlite
    .prepare(
      'INSERT OR REPLACE INTO admins (id, full_name, email, password_hash, role, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
    )
    .run('adm-1', 'Super Admin', email, pwHash, 'admin', now, now);
  const rawToken = 'raw-admin-vac-tok';
  const tokHash = await hashAdminSessionToken(rawToken, env);
  db.sqlite
    .prepare(
      'INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run('asess-vac', 'adm-1', tokHash, future, now, now);
  return `${ADMIN_SESSION_COOKIE_NAME}=${rawToken}`;
}

async function seedStaffSession(db, env, email = 'vac-staff@example.com') {
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 3600_000).toISOString();
  const pwHash = await hashPassword('StaffPass123!');
  db.sqlite
    .prepare(
      'INSERT OR REPLACE INTO users (id, full_name, email, phone, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
    )
    .run('staff-v1', 'Asha Clinic Staff', email, '+919876500022', pwHash, now, now);
  const rawToken = 'raw-staff-vac-tok';
  const tokHash = await hashSessionToken(rawToken, env);
  db.sqlite
    .prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run('sess-staff-vac', 'staff-v1', tokHash, future, now, now);
  return `${SESSION_COOKIE_NAME}=${rawToken}`;
}

function withMockedFetch(handler, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve().then(fn).finally(() => {
    globalThis.fetch = orig;
  });
}

async function callWorker(env, path, { method = 'GET', body, formData, cookie = '', headers = {} } = {}) {
  const h = new Headers(headers);
  if (body !== undefined) h.set('Content-Type', 'application/json');
  if (cookie) h.set('Cookie', cookie);
  const req = new Request(`https://medicsyspharmacy.in${path}`, {
    method,
    headers: h,
    body: formData !== undefined ? formData : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env);
  const ct = res.headers.get('Content-Type') || '';
  if (!ct.includes('application/json')) {
    return { res, status: res.status, text: await res.text(), json: null };
  }
  return { res, status: res.status, json: await res.json() };
}

test('Vaccination 01: GET /api/vaccination returns active vaccines and upcoming slots', async () => {
  const env = createEnv(null);
  await withMockedFetch(async (url) => {
    const u = String(url);
    if (u.includes('/rest/v1/vaccination_services')) {
      return new Response(
        JSON.stringify([
          {
            id: VAC_ID,
            doctor_id: DOC_ID,
            name: 'Influenza (Flu) Vaccine',
            slug: 'influenza-flu-vaccine',
            category: 'Adult Vaccination',
            age_group: 'Adults & Seniors (18+)',
            dose_info: 'Single Annual Dose',
            price_inr: 850,
            mrp_inr: 1000,
            preparation: 'Carry previous immunization card if available',
            description: 'Cold-chain stored quadrivalent seasonal flu shot.',
            image_url: '/images/products/medical-devices.svg',
            image_path: '',
            is_active: true,
            created_at: '2026-12-17T00:00:00Z',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_slots')) {
      return new Response(
        JSON.stringify([
          {
            id: VAC_SLOT_ID,
            vaccination_service_id: VAC_ID,
            doctor_id: DOC_ID,
            slot_date: '2099-12-15',
            slot_time: '10:00 AM - 10:30 AM',
            is_booked: false,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/doctors')) {
      return new Response(
        JSON.stringify([
          { id: DOC_ID, full_name: 'Dr. Ankit Verma', slug: 'dr-ankit', specialty: 'General Physician', is_active: true },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }, async () => {
    const { status, json } = await callWorker(env, '/api/vaccination');
    assert.equal(status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.tablesReady, true);
    assert.equal(json.vaccinationServices.length, 1);
    assert.equal(json.vaccinationServices[0].ageGroup, 'Adults & Seniors (18+)');
    assert.equal(json.vaccinationServices[0].doseInfo, 'Single Annual Dose');
    assert.equal(json.slots.length, 1);
  });
});

test('Vaccination 02: home visit enforces Satanpur village & 15 km boundary, plus slot rollback on insert failure', async () => {
  const env = createEnv(null);
  let slotBookedState = false;

  await withMockedFetch(async (url, init) => {
    const u = String(url);
    const method = (init?.method || 'GET').toUpperCase();
    if (u.includes('/rest/v1/vaccination_services') && method === 'GET') {
      return new Response(
        JSON.stringify([
          {
            id: VAC_ID,
            name: 'Tetanus (TT) Vaccine',
            slug: 'tetanus-tt-vaccine',
            price_inr: 250,
            mrp_inr: 300,
            age_group: 'All Ages',
            dose_info: 'Booster Dose',
            is_active: true,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_slots') && method === 'GET') {
      return new Response(
        JSON.stringify([
          {
            id: VAC_SLOT_ID,
            vaccination_service_id: VAC_ID,
            slot_date: '2099-12-15',
            slot_time: '10:00 AM - 10:30 AM',
            is_booked: slotBookedState,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_slots') && method === 'PATCH') {
      const body = JSON.parse(String(init.body || '{}'));
      slotBookedState = Boolean(body.is_booked);
      return new Response(
        JSON.stringify([{ id: VAC_SLOT_ID, is_booked: slotBookedState }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_bookings') && method === 'POST') {
      return new Response(JSON.stringify({ code: '50000', message: 'Simulated booking write failure' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }, async () => {
    const badVillage = await callWorker(env, '/api/vaccination/book', {
      method: 'POST',
      body: {
        vaccinationServiceId: VAC_ID,
        slotId: VAC_SLOT_ID,
        visitMode: 'home_visit',
        villageName: 'Patna',
        addressLine: 'Boring Road, Patna',
        distanceKm: 3,
        patientName: 'Sita Devi',
        patientPhone: '9876543210',
        paymentMethod: 'offline',
      },
    });
    assert.equal(badVillage.status, 400);
    assert.match(badVillage.json.error, /Satanpur/i);

    const badDist = await callWorker(env, '/api/vaccination/book', {
      method: 'POST',
      body: {
        vaccinationServiceId: VAC_ID,
        slotId: VAC_SLOT_ID,
        visitMode: 'home_visit',
        villageName: 'Satanpur',
        addressLine: 'Ward 4, Satanpur',
        distanceKm: 18,
        patientName: 'Sita Devi',
        patientPhone: '9876543210',
        paymentMethod: 'offline',
      },
    });
    assert.equal(badDist.status, 400);

    const rollbackRes = await callWorker(env, '/api/vaccination/book', {
      method: 'POST',
      body: {
        vaccinationServiceId: VAC_ID,
        slotId: VAC_SLOT_ID,
        visitMode: 'home_visit',
        villageName: 'Satanpur',
        addressLine: 'Ward 4, Satanpur',
        distanceKm: 8,
        patientName: 'Sita Devi',
        patientPhone: '9876543210',
        paymentMethod: 'offline',
      },
    });
    assert.equal(rollbackRes.status, 502);
    assert.equal(slotBookedState, false, 'Slot lock must roll back to false if booking insert fails');
  });
});

test('Vaccination 03: Razorpay order, HMAC verification, server total (8 km = Rs 60 visit fee), Mailjet invoice, & VAC QR verification', async () => {
  const db = createTestD1();
  const env = createEnv(db);
  const staffCookie = await seedStaffSession(db, env);
  let bookingRow = null;
  let mailjetCalled = false;

  await withMockedFetch(async (url, init) => {
    const u = String(url);
    const method = (init?.method || 'GET').toUpperCase();

    if (u.startsWith('https://api.razorpay.com/v1/orders') && method === 'POST') {
      return new Response(
        JSON.stringify({ id: 'order_vac_1', amount: 91000, currency: 'INR' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.startsWith('https://api.mailjet.com/')) {
      mailjetCalled = true;
      return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/rest/v1/delivery_staff')) {
      return new Response(
        JSON.stringify([
          {
            id: 'staff-v1',
            email: 'vac-staff@example.com',
            full_name: 'Asha Clinic Staff',
            role: 'clinic_staff',
            can_scan_qr: true,
            is_active: true,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_services')) {
      return new Response(
        JSON.stringify([
          {
            id: VAC_ID,
            name: 'Influenza (Flu) Vaccine',
            slug: 'influenza-flu-vaccine',
            age_group: 'Adults & Seniors (18+)',
            dose_info: 'Single Annual Dose',
            price_inr: 850,
            mrp_inr: 1000,
            is_active: true,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_slots') && method === 'GET') {
      return new Response(
        JSON.stringify([
          {
            id: VAC_SLOT_ID,
            vaccination_service_id: VAC_ID,
            slot_date: '2099-12-15',
            slot_time: '10:00 AM - 10:30 AM',
            is_booked: Boolean(bookingRow),
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_slots') && method === 'PATCH') {
      return new Response(JSON.stringify([{ id: VAC_SLOT_ID, is_booked: true }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/rest/v1/vaccination_bookings') && method === 'POST') {
      const b = JSON.parse(String(init.body));
      bookingRow = {
        id: VAC_BOOKING_ID,
        ...b,
        created_at: '2026-12-17T05:00:00Z',
      };
      return new Response(JSON.stringify([bookingRow]), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/rest/v1/vaccination_bookings') && method === 'GET') {
      return new Response(JSON.stringify(bookingRow ? [bookingRow] : []), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (u.includes('/rest/v1/vaccination_bookings') && method === 'PATCH') {
      const p = JSON.parse(String(init.body));
      bookingRow = { ...bookingRow, ...p };
      return new Response(JSON.stringify([bookingRow]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }, async () => {
    const orderRes = await callWorker(env, '/api/vaccination/razorpay/order', {
      method: 'POST',
      body: {
        vaccinationServiceId: VAC_ID,
        slotId: VAC_SLOT_ID,
        visitMode: 'home_visit',
        villageName: 'Satanpur',
        addressLine: 'Ward 4, Satanpur',
        distanceKm: 8,
        patientName: 'Sita Devi',
        patientPhone: '9876543210',
        patientEmail: 'sita@example.com',
      },
    });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.json.totalInr, 910); // 850 vaccine + (8-5)*20 = 910
    assert.match(orderRes.json.bookingNumber, /^VAC-/);

    const paymentId = 'pay_vac_001';
    const sig = await computeRazorpaySignature({
      orderId: orderRes.json.razorpayOrderId,
      paymentId,
      keySecret: env.RAZORPAY_KEY_SECRET,
    });
    const checkoutToken = await createCheckoutIntegrityToken({
      razorpayOrderId: orderRes.json.razorpayOrderId,
      amountPaise: 91000,
      orderNumber: orderRes.json.bookingNumber,
      secret: env.AUTH_SESSION_SECRET,
    });

    const bookRes = await callWorker(env, '/api/vaccination/book', {
      method: 'POST',
      body: {
        vaccinationServiceId: VAC_ID,
        slotId: VAC_SLOT_ID,
        visitMode: 'home_visit',
        villageName: 'Satanpur',
        addressLine: 'Ward 4, Satanpur',
        distanceKm: 8,
        patientName: 'Sita Devi',
        patientPhone: '9876543210',
        patientEmail: 'sita@example.com',
        paymentMethod: 'razorpay',
        razorpayOrderId: orderRes.json.razorpayOrderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: sig,
        checkoutToken,
      },
    });
    assert.equal(bookRes.status, 201);
    assert.equal(bookRes.json.booking.visitFeeInr, 60);
    assert.equal(bookRes.json.booking.totalInr, 910);
    assert.equal(mailjetCalled, true);

    const lookupRes = await callWorker(env, '/api/qr/lookup', {
      method: 'POST',
      cookie: staffCookie,
      body: {
        refNumber: bookRes.json.booking.bookingNumber,
        name: 'Sita Devi',
        token: bookRes.json.booking.qrToken,
      },
    });
    assert.equal(lookupRes.status, 200);
    assert.equal(lookupRes.json.record.type, 'vaccination');

    const completeRes = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      cookie: staffCookie,
      body: {
        type: 'vaccination',
        refNumber: bookRes.json.booking.bookingNumber,
        name: 'Sita Devi',
        token: bookRes.json.booking.qrToken,
      },
    });
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.json.record.status, 'completed');
    assert.equal(completeRes.json.record.isDone, true);
  });
});

test('Vaccination 04: Admin RBAC + create, edit, pause/activate, slots, and booking status management', async () => {
  const db = createTestD1();
  const env = createEnv(db);
  const adminCookie = await seedAdminSession(db, env);

  const unauthRes = await callWorker(env, '/api/admin/vaccination', {
    method: 'POST',
    body: { name: 'Flu Vaccine', priceInr: 850 },
  });
  assert.equal(unauthRes.status, 401);

  await withMockedFetch(async (url, init) => {
    const u = String(url);
    const method = (init?.method || 'GET').toUpperCase();
    if (u.includes('/rest/v1/vaccination_services') && method === 'POST') {
      const b = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify([{ id: VAC_ID, created_at: '2026-12-17T05:00:00Z', ...b }]),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_services') && method === 'GET') {
      return new Response(
        JSON.stringify([{ id: VAC_ID, price_inr: 850, mrp_inr: 1000, image_path: '' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_services') && method === 'PATCH') {
      const p = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify([{ id: VAC_ID, name: p.name || 'Flu Vaccine', slug: 'flu-vaccine', price_inr: p.price_inr || 900, is_active: p.is_active ?? false }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_slots') && method === 'POST') {
      const rows = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify(rows.map((r, i) => ({ id: VAC_SLOT_ID, created_at: '2026-12-17T05:00:00Z', ...r, slot_index: i }))),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (u.includes('/rest/v1/vaccination_bookings') && method === 'PATCH') {
      const p = JSON.parse(String(init.body));
      return new Response(
        JSON.stringify([{
          id: VAC_BOOKING_ID,
          booking_number: 'VAC-20261217-0001',
          vaccination_service_id: VAC_ID,
          slot_id: VAC_SLOT_ID,
          patient_name: 'Sita Devi',
          patient_phone: '+919876543210',
          payment_method: 'offline',
          payment_status: 'pending',
          booking_status: p.booking_status || 'completed',
          verified_by: p.verified_by || '',
        }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } });
  }, async () => {
    const createRes = await callWorker(env, '/api/admin/vaccination', {
      method: 'POST',
      cookie: adminCookie,
      headers: { Origin: 'https://medicsyspharmacy.in' },
      body: {
        name: 'Influenza (Flu) Vaccine',
        category: 'Adult Vaccination',
        ageGroup: 'Adults & Seniors (18+)',
        doseInfo: 'Single Annual Dose',
        priceInr: 850,
        mrpInr: 1000,
      },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.json.vaccinationService.name, 'Influenza (Flu) Vaccine');

    const patchRes = await callWorker(env, `/api/admin/vaccination/${VAC_ID}`, {
      method: 'PATCH',
      cookie: adminCookie,
      headers: { Origin: 'https://medicsyspharmacy.in' },
      body: { isActive: false, priceInr: 900 },
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.json.vaccinationService.isActive, false);

    const slotRes = await callWorker(env, '/api/admin/vaccination/slots', {
      method: 'POST',
      cookie: adminCookie,
      headers: { Origin: 'https://medicsyspharmacy.in' },
      body: {
        vaccinationServiceId: VAC_ID,
        slotDate: '2099-12-20',
        slotTimes: ['10:00 AM - 10:30 AM'],
      },
    });
    assert.equal(slotRes.status, 201);
    assert.equal(slotRes.json.slots.length, 1);

    const bookingPatch = await callWorker(env, `/api/admin/vaccination/bookings/${VAC_BOOKING_ID}`, {
      method: 'PATCH',
      cookie: adminCookie,
      headers: { Origin: 'https://medicsyspharmacy.in' },
      body: { bookingStatus: 'completed' },
    });
    assert.equal(bookingPatch.status, 200);
    assert.equal(bookingPatch.json.booking.bookingStatus, 'completed');
  });
});

test('Vaccination 05: SEO, SSR prerender, & Nav links expose Vaccination cleanly', async () => {
  const meta = getRouteMeta({
    pathname: '/vaccination',
    vaccinationServices: [
      { id: VAC_ID, slug: 'flu-vaccine', name: 'Flu Vaccine', priceInr: 850, isActive: true },
    ],
  });
  assert.ok(meta.title.length >= 15 && meta.title.length <= 60);
  assert.ok(meta.description.length >= 50 && meta.description.length <= 155);
  assert.ok(meta.jsonLd['@graph'].some((n) => n['@type'] === 'MedicalProcedure'));

  const vite = await createServer({
    root: PROJECT_ROOT,
    configFile: false,
    plugins: [react()],
    logLevel: 'silent',
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
  });

  try {
    const { renderPrerenderedPage } = await vite.ssrLoadModule('/src/entry-server.jsx');
    const rendered = renderPrerenderedPage({
      pathname: '/vaccination',
      initialCatalog: {
        categories: [],
        products: [],
        doctors: [],
        doctorSlots: [],
        labTests: [],
        labSlots: [],
        physiotherapyServices: [],
        physiotherapySlots: [],
        vaccinationServices: [
          {
            id: VAC_ID,
            slug: 'flu-vaccine',
            name: 'Influenza (Flu) Vaccine',
            ageGroup: 'Adults & Seniors (18+)',
            doseInfo: 'Single Annual Dose',
            priceInr: 850,
            isActive: true,
          },
        ],
        vaccinationSlots: [],
      },
    });
    assert.equal(rendered.statusCode, 200);
    assert.match(rendered.appHtml, /Vaccination/i);
    assert.match(rendered.appHtml, /Influenza \(Flu\) Vaccine/);
  } finally {
    await vite.close();
  }

  const svcNav = navigationLinks.find((n) => n.id === 'services');
  assert.ok(svcNav.dropdown.some((d) => d.href === '/vaccination'));
});
