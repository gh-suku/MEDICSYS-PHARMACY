import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

import { calculateDeliveryFeeInr, DELIVERY_CONFIG } from '../src/data/catalogDefaults.js';
import {
  clearCachedCart,
  clearCachedPlacedOrders,
  loadCachedCart,
  loadCachedPlacedOrders,
  saveCachedCart,
  saveCachedPlacedOrder,
} from '../src/utils/localStoreCache.js';
import worker from '../worker/index.js';
import { hashAdminSessionToken, hashPassword, hashSessionToken } from '../worker/lib/crypto.js';
import { ADMIN_SESSION_COOKIE_NAME, SESSION_COOKIE_NAME } from '../worker/lib/http.js';
import { buildPaymentInvoicePdfBytes } from '../worker/lib/invoicePdf.js';
import { sendOtpEmail, sendPaymentInvoiceEmail } from '../worker/lib/mailjet.js';
import { createQrVerificationToken, generateQrPngBytes } from '../worker/lib/qr.js';

const MIGRATION_0001 = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const MIGRATION_0002 = readFileSync(new URL('../migrations/0002_admin_portal.sql', import.meta.url), 'utf8');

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

function createEnv(db) {
  return {
    DB: db,
    AUTH_SESSION_SECRET: 'updates_v2_test_secret_material_123456',
    SUPABASE_URL: 'https://updates-v2-mock.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_updates_v2',
    SUPABASE_SECRET_KEY: 'sb_secret_updates_v2',
    RAZORPAY_KEY_ID: 'rzp_test_updates_v2',
    RAZORPAY_KEY_SECRET: 'rzp_sec_updates_v2',
    TURNSTILE_SECRET_KEY: '',
  };
}

async function callWorker(env, path, { method = 'GET', body, cookie = '' } = {}) {
  const headers = {
    Origin: 'https://medicsyspharmacy.in',
  };
  if (cookie) headers.Cookie = cookie;
  const init = { method, headers };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const req = new Request(`https://medicsyspharmacy.in${path}`, init);
  const res = await worker.fetch(req, env);
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json, headers: res.headers };
}

test('UpdatesV2 01: calculateDeliveryFeeInr enforces 15 km limit with first 5 km FREE and Rs 20/km beyond 5 km', () => {
  assert.equal(DELIVERY_CONFIG.freeDistanceKm, 5);
  assert.equal(DELIVERY_CONFIG.maxDistanceKm, 15);
  assert.equal(DELIVERY_CONFIG.ratePerKmInr, 20);
  assert.equal(calculateDeliveryFeeInr(0), 0);
  assert.equal(calculateDeliveryFeeInr(2), 0);
  assert.equal(calculateDeliveryFeeInr(5), 0);
  assert.equal(calculateDeliveryFeeInr(5.5), 10);
  assert.equal(calculateDeliveryFeeInr(8), 60);
  assert.equal(calculateDeliveryFeeInr(12.25), 145);
  assert.equal(calculateDeliveryFeeInr(15), 200);
});

test('UpdatesV2 02: localStoreCache persists cart items and placed orders safely across simulated reloads', () => {
  const backing = new Map();
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (k) => (backing.has(k) ? backing.get(k) : null),
      setItem: (k, v) => backing.set(k, String(v)),
      removeItem: (k) => backing.delete(k),
    },
  };

  try {
    saveCachedCart([
      { id: 'p-1', name: 'Dolo 650', price: 32, quantity: 2, imageUrl: '/img/dolo.png' },
      { id: '', name: 'Invalid', price: 0, quantity: 1 },
    ]);
    const loadedCart = loadCachedCart();
    assert.equal(loadedCart.length, 1);
    assert.equal(loadedCart[0].id, 'p-1');
    assert.equal(loadedCart[0].quantity, 2);
    assert.equal(loadedCart[0].imageUrl, '/img/dolo.png');

    clearCachedCart();
    assert.deepEqual(loadCachedCart(), []);

    saveCachedPlacedOrder({
      orderNumber: 'MED-20261214-CACHE1',
      customerName: 'Ramesh',
      totalInr: 140,
      qrToken: 'MQR-CACHE1',
      items: [{ id: 'p-1', name: 'Dolo 650', quantity: 2, price: 32, imageUrl: '/img/dolo.png' }],
    });
    const orders = loadCachedPlacedOrders();
    assert.equal(orders.length, 1);
    assert.equal(orders[0].orderNumber, 'MED-20261214-CACHE1');
    assert.equal(orders[0].items[0].imageUrl, '/img/dolo.png');

    clearCachedPlacedOrders();
    assert.deepEqual(loadCachedPlacedOrders(), []);
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('UpdatesV2 03: QR PNG generator produces valid PNG bytes and Mailjet embeds cid:medicsys-qr-pass with green/white/tomato-red responsive HTML', async () => {
  const pngBytes = generateQrPngBytes('https://medicsyspharmacy.in/scan-qr?type=order&id=MED-123&name=Ramesh', {
    scale: 6,
    margin: 2,
  });
  assert.ok(pngBytes instanceof Uint8Array);
  assert.deepEqual(Array.from(pngBytes.slice(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const pngText = Buffer.from(pngBytes).toString('latin1');
  assert.ok(pngText.includes('IHDR'));
  assert.ok(pngText.includes('IDAT'));
  assert.ok(pngText.includes('IEND'));

  const pdfBytes = buildPaymentInvoicePdfBytes({
    invoiceType: 'Pharmacy Order',
    referenceNumber: 'MED-PNG-PDF',
    customerName: 'Ramesh Kumar',
    customerEmail: 'ramesh@example.com',
    customerPhone: '9876543210',
    subtotalInr: 100,
    extraFeeLabel: 'Satanpur Home Delivery (8 km)',
    extraFeeInr: 60,
    totalInr: 160,
    qrToken: 'MQR-TEST1234',
    qrVerifyUrl: 'https://medicsyspharmacy.in/scan-qr?type=order&id=MED-PNG-PDF&name=Ramesh+Kumar&token=MQR-TEST1234',
  });
  const pdfStr = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(pdfStr.startsWith('%PDF-1.4'));
  assert.ok(pdfStr.includes('0.953 0.153 0.184 rg')); // Tomato Red invoice badge
  assert.ok(pdfStr.includes('re f')); // Vector QR modules drawn in PDF

  const sentPayloads = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('mailjet.com')) {
      sentPayloads.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };

  try {
    const mailEnv = {
      MAILJET_API_KEY: 'mj_k',
      MAILJET_SECRET_KEY: 'mj_s',
      MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
      MAILJET_ACCOUNT_EMAIL: 'account@medicsyspharmacy.in',
    };
    const otpRes = await sendOtpEmail({
      toEmail: 'user@example.com',
      toName: 'Ramesh Kumar',
      otpCode: '123456',
      purpose: 'signup',
      env: mailEnv,
    });
    assert.equal(otpRes.ok, true);

    const invRes = await sendPaymentInvoiceEmail({
      toEmail: 'user@example.com',
      toName: 'Ramesh Kumar',
      invoiceType: 'Pharmacy Order',
      referenceNumber: 'MED-PNG-PDF',
      customerPhone: '9876543210',
      fulfillmentSummary: 'Satanpur (8 km)',
      items: [{ name: 'Dolo 650', quantity: 2, unitPriceInr: 50, lineTotalInr: 100 }],
      subtotalInr: 100,
      extraFeeLabel: 'Delivery Fee',
      extraFeeInr: 60,
      totalInr: 160,
      qrToken: 'MQR-TEST1234',
      qrVerifyUrl: 'https://medicsyspharmacy.in/scan-qr?type=order&id=MED-PNG-PDF&name=Ramesh+Kumar&token=MQR-TEST1234',
      env: mailEnv,
    });
    assert.equal(invRes.ok, true);

    assert.equal(sentPayloads.length, 2);
    const otpHtml = sentPayloads[0].Messages[0].HTMLPart;
    const invMsg = sentPayloads[1].Messages[0];
    const invHtml = invMsg.HTMLPart;

    for (const html of [otpHtml, invHtml]) {
      assert.match(html, /@media only screen and \(max-width:\s*600px\)/i);
      assert.match(html, /#064B32/i);
      assert.match(html, /#078A3D/i);
      assert.match(html, /#F3272F/i);
      assert.equal(/#ff6b00/i.test(html), false, 'Old orange accent must be replaced with Tomato Red');
    }

    assert.match(otpHtml, /123456/);
    assert.match(invHtml, /src="cid:medicsys-qr-pass"/);
    assert.equal(
      /Open QR Verification Pass/i.test(invHtml),
      false,
      'Invoice email must display only the inline QR image without a clickable Open QR Pass link'
    );
    assert.equal(/\/scan-qr/i.test(invHtml), false, 'Invoice email HTML must not contain /scan-qr links');
    assert.equal(/\/scan-qr/i.test(invMsg.TextPart || ''), false, 'Invoice email TextPart must not contain /scan-qr links');
    assert.equal(/\/admin/i.test(invHtml), false, 'Invoice email HTML must not expose /admin links');
    assert.equal(invMsg.Attachments[0].ContentType, 'application/pdf');
    assert.equal(invMsg.InlinedAttachments[0].ContentType, 'image/png');
    assert.equal(invMsg.InlinedAttachments[0].ContentID, 'medicsys-qr-pass');
    const decodedAttachment = Buffer.from(invMsg.InlinedAttachments[0].Base64Content, 'base64');
    assert.deepEqual(Array.from(decodedAttachment.slice(0, 8)), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('UpdatesV2 04: Manual Admin assign & Pickup QR both mark out_for_delivery; only Customer QR completes; tokens stay isolated', async () => {
  const db = createTestD1();
  const env = createEnv(db);

  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 3600_000).toISOString();
  const passHash = await hashPassword('AdminPass!99');
  await db
    .prepare('INSERT INTO admins (id, full_name, email, password_hash, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind('admin-1', 'Super Admin', 'admin@medicsyspharmacy.in', passHash, 1, nowIso, nowIso)
    .run();
  const adminToken = 'adm_tok_v2';
  const adminHash = await hashAdminSessionToken(adminToken, env);
  await db
    .prepare('INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, ip_address, user_agent, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind('as-1', 'admin-1', adminHash, expiresAt, '127.0.0.1', 'test', nowIso, nowIso)
    .run();

  const riderUserId = 'user-rider-1';
  const rider2UserId = 'user-rider-2';
  await db
    .prepare('INSERT INTO users (id, full_name, email, phone, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(riderUserId, 'Raju Rider', 'raju.rider@example.com', '+919876500001', passHash, 1, nowIso, nowIso)
    .run();
  await db
    .prepare('INSERT INTO users (id, full_name, email, phone, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(rider2UserId, 'Aman Rider', 'aman.rider@example.com', '+919876500002', passHash, 1, nowIso, nowIso)
    .run();

  const riderToken = 'usr_tok_rider';
  const rider2Token = 'usr_tok_rider2';
  const riderHash = await hashSessionToken(riderToken, env);
  const rider2Hash = await hashSessionToken(rider2Token, env);
  await db
    .prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind('us-1', riderUserId, riderHash, expiresAt, nowIso, nowIso)
    .run();
  await db
    .prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind('us-2', rider2UserId, rider2Hash, expiresAt, nowIso, nowIso)
    .run();

  const order1Id = '99999999-9999-4999-8999-999999999999';
  const order2Id = '99999999-9999-4999-8999-999999999998';
  const deliveryQrToken1 = await createQrVerificationToken({
    kind: 'order',
    refNumber: 'MED-20261214-TWOQR',
    customerName: 'Ramesh Kumar',
    stage: 'delivery',
    env,
  });
  const deliveryQrToken2 = await createQrVerificationToken({
    kind: 'order',
    refNumber: 'MED-20261214-WAY01',
    customerName: 'Sita Devi',
    stage: 'delivery',
    env,
  });

  const orders = [
    {
      id: order1Id,
      order_number: 'MED-20261214-TWOQR',
      customer_name: 'Ramesh Kumar',
      customer_phone: '9876543210',
      fulfillment_type: 'delivery',
      payment_method: 'razorpay',
      payment_status: 'paid',
      village_name: 'Satanpur',
      address_line: 'Ward 6, Satanpur',
      distance_km: 4,
      total_inr: 260,
      order_status: 'placed',
      qr_token: deliveryQrToken1,
      assigned_delivery_email: '',
      assigned_delivery_name: '',
      delivery_verified_at: null,
      delivery_verified_by: '',
    },
    {
      id: order2Id,
      order_number: 'MED-20261214-WAY01',
      customer_name: 'Sita Devi',
      customer_phone: '9876543211',
      fulfillment_type: 'delivery',
      payment_method: 'razorpay',
      payment_status: 'paid',
      village_name: 'Satanpur',
      address_line: 'Ward 3, Satanpur',
      distance_km: 3,
      total_inr: 180,
      order_status: 'placed',
      qr_token: deliveryQrToken2,
      assigned_delivery_email: '',
      assigned_delivery_name: '',
      delivery_verified_at: null,
      delivery_verified_by: '',
    },
  ];

  const staffRows = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      user_id: rider2UserId,
      full_name: 'Aman Rider',
      email: 'aman.rider@example.com',
      phone: '+919876500002',
      role: 'delivery_staff',
      can_scan_qr: true,
      is_active: true,
    },
  ];

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || 'GET').toUpperCase();
    if (u.includes('/rest/v1/delivery_staff')) {
      if (method === 'GET') {
        const emailMatchParam = u.match(/email=eq\.([^&]+)/);
        if (emailMatchParam) {
          const targetEmail = decodeURIComponent(emailMatchParam[1]).toLowerCase();
          return new Response(
            JSON.stringify(staffRows.filter((s) => s.email.toLowerCase() === targetEmail)),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify(staffRows), { status: 200 });
      }
      if (method === 'POST') {
        const body = JSON.parse(init.body);
        const created = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', ...body };
        staffRows.push(created);
        return new Response(JSON.stringify([created]), { status: 201 });
      }
    }
    if (u.includes('/rest/v1/orders')) {
      const idMatch = u.match(/id=eq\.([^&]+)/);
      const refMatch = u.match(/order_number=eq\.([^&]+)/);
      const targetOrder = orders.find(
        (o) =>
          (idMatch && o.id === decodeURIComponent(idMatch[1])) ||
          (refMatch && o.order_number === decodeURIComponent(refMatch[1]))
      );
      if (method === 'GET') {
        if (idMatch || refMatch) {
          return new Response(JSON.stringify(targetOrder ? [targetOrder] : []), { status: 200 });
        }
        return new Response(JSON.stringify(orders), { status: 200 });
      }
      if (method === 'PATCH') {
        if (!targetOrder) return new Response('[]', { status: 200 });
        Object.assign(targetOrder, JSON.parse(init.body));
        return new Response(JSON.stringify([targetOrder]), { status: 200 });
      }
    }
    if (u.includes('/rest/v1/order_items')) {
      return new Response(JSON.stringify([{ product_name: 'Dolo 650', quantity: 2, line_total_inr: 200 }]), { status: 200 });
    }
    return new Response('[]', { status: 200 });
  };

  try {
    const adminCookie = `${ADMIN_SESSION_COOKIE_NAME}=${adminToken}`;
    const riderCookie = `${SESSION_COOKIE_NAME}=${riderToken}`;
    const rider2Cookie = `${SESSION_COOKIE_NAME}=${rider2Token}`;

    // Way 1: Admin picks partner by user ID on order 2 -> auto-provisions delivery_staff AND sets out_for_delivery!
    const assignRes = await callWorker(env, `/api/admin/orders/${order2Id}/delivery`, {
      method: 'PATCH',
      cookie: adminCookie,
      body: { assignedDeliveryUserId: riderUserId },
    });
    assert.equal(assignRes.status, 200);
    assert.equal(assignRes.json.order.assigned_delivery_email, 'raju.rider@example.com');
    assert.equal(assignRes.json.order.assigned_delivery_name, 'Raju Rider');
    assert.equal(assignRes.json.order.order_status, 'out_for_delivery');
    assert.ok(assignRes.json.order.dispatch_qr_token?.startsWith('MQR-D-'));
    assert.match(assignRes.json.order.dispatch_qr_url, /stage=dispatch/);
    assert.equal(assignRes.json.order.delivery_qr_token, undefined, 'Admin must not receive customer delivery_qr_token');
    assert.equal(assignRes.json.order.delivery_qr_url, undefined, 'Admin must not receive customer delivery_qr_url');
    assert.equal(assignRes.json.order.qr_token, undefined, 'Admin must not receive customer qr_token');
    assert.equal(staffRows.length, 2);

    // Admin overview gets Pickup QR for placed/active orders, and never customer qr_token
    const overviewRes = await callWorker(env, '/api/admin/overview', {
      method: 'GET',
      cookie: adminCookie,
    });
    assert.equal(overviewRes.status, 200);
    const adminOrder1 = overviewRes.json.orders.find((o) => o.id === order1Id);
    assert.ok(adminOrder1?.dispatch_qr_token?.startsWith('MQR-D-'));
    assert.equal(adminOrder1?.qr_token, undefined);
    assert.equal(adminOrder1?.delivery_qr_token, undefined);

    // Forged dispatch token fails
    const badDispatch = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      cookie: riderCookie,
      body: {
        type: 'order',
        refNumber: orders[0].order_number,
        name: orders[0].customer_name,
        token: 'MQR-D-00000000000000',
        stage: 'dispatch',
      },
    });
    assert.equal(badDispatch.status, 403);

    // Way 2: Rider scans Pickup QR on unassigned order 1 -> claims order into bag & marks out_for_delivery
    const dispatchRes = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      cookie: riderCookie,
      body: {
        type: 'order',
        refNumber: orders[0].order_number,
        name: orders[0].customer_name,
        token: adminOrder1.dispatch_qr_token,
        stage: 'dispatch',
      },
    });
    assert.equal(dispatchRes.status, 200);
    assert.equal(dispatchRes.json.qrStage, 'dispatch');
    assert.equal(dispatchRes.json.alreadyOutForDelivery, false);
    assert.equal(dispatchRes.json.record.status, 'out_for_delivery');
    assert.equal(dispatchRes.json.record.assignedDeliveryName, 'Raju Rider');
    assert.equal(dispatchRes.json.record.isOutForDelivery, true);
    assert.equal(dispatchRes.json.record.isDone, false);
    assert.equal(dispatchRes.json.record.qrToken, undefined, 'Scanner response must not leak customer qrToken');
    assert.equal(dispatchRes.json.record.qrVerifyUrl, undefined, 'Scanner response must not leak customer qrVerifyUrl');

    // Re-scanning Pickup QR by the same rider is idempotent
    const dispatchAgain = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      cookie: riderCookie,
      body: {
        type: 'order',
        refNumber: orders[0].order_number,
        name: orders[0].customer_name,
        token: adminOrder1.dispatch_qr_token,
        stage: 'dispatch',
      },
    });
    assert.equal(dispatchAgain.status, 200);
    assert.equal(dispatchAgain.json.alreadyOutForDelivery, true);

    // Different partner trying to steal Pickup QR when already out_for_delivery gets 409
    const otherRiderSteal = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      cookie: rider2Cookie,
      body: {
        type: 'order',
        refNumber: orders[0].order_number,
        name: orders[0].customer_name,
        token: adminOrder1.dispatch_qr_token,
        stage: 'dispatch',
      },
    });
    assert.equal(otherRiderSteal.status, 409);

    // Delivery queue & lookup never return customer qrToken to rider
    const deskRes = await callWorker(env, '/api/qr/deliveries', {
      method: 'GET',
      cookie: riderCookie,
    });
    assert.equal(deskRes.status, 200);
    for (const del of deskRes.json.deliveries) {
      assert.equal(del.qrToken, undefined);
      assert.equal(del.qrVerifyUrl, undefined);
      assert.equal(del.dispatchQrToken, undefined);
      assert.equal(del.dispatchQrVerifyUrl, undefined);
    }

    const lookupRes = await callWorker(env, '/api/qr/lookup', {
      method: 'POST',
      cookie: riderCookie,
      body: {
        type: 'order',
        refNumber: orders[0].order_number,
        name: orders[0].customer_name,
      },
    });
    assert.equal(lookupRes.status, 200);
    assert.equal(lookupRes.json.record.qrToken, undefined);
    assert.equal(lookupRes.json.record.qrVerifyUrl, undefined);

    // Rider scans Customer Verification QR -> marks order_status = completed (Done)
    const handoverRes = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      cookie: riderCookie,
      body: {
        type: 'order',
        refNumber: orders[0].order_number,
        name: orders[0].customer_name,
        token: deliveryQrToken1,
        stage: 'delivery',
      },
    });
    assert.equal(handoverRes.status, 200);
    assert.equal(handoverRes.json.qrStage, 'delivery');
    assert.equal(handoverRes.json.alreadyCompleted, false);
    assert.equal(handoverRes.json.record.status, 'completed');
    assert.equal(handoverRes.json.record.isDone, true);
    assert.equal(handoverRes.json.record.verifiedBy, 'raju.rider@example.com');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('UpdatesV2 05: Regular user session is isolated from Admin Console and QR Desk routes and UI exposes zero admin/scan links to customers', async () => {
  const db = createTestD1();
  const env = createEnv(db);

  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 3600_000).toISOString();
  const passHash = await hashPassword('CustomerPass!99');
  const customerUserId = 'user-customer-1';
  await db
    .prepare('INSERT INTO users (id, full_name, email, phone, password_hash, email_verified, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(customerUserId, 'Ramesh Customer', 'customer@example.com', '+919876543210', passHash, 1, nowIso, nowIso)
    .run();

  const customerToken = 'usr_tok_customer_only';
  const customerHash = await hashSessionToken(customerToken, env);
  await db
    .prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind('us-cust-1', customerUserId, customerHash, expiresAt, nowIso, nowIso)
    .run();

  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('[]', { status: 200 });

  try {
    const customerCookie = `${SESSION_COOKIE_NAME}=${customerToken}`;

    const adminPageRes = await callWorker(env, '/admin', { method: 'GET', cookie: customerCookie });
    assert.equal(adminPageRes.status, 302);
    assert.match(adminPageRes.headers.get('location') || '', /\/admin\/login$/);

    const adminOrdersPageRes = await callWorker(env, '/admin/orders', { method: 'GET', cookie: customerCookie });
    assert.equal(adminOrdersPageRes.status, 302);
    assert.match(adminOrdersPageRes.headers.get('location') || '', /\/admin\/login$/);

    const adminApiRes = await callWorker(env, '/api/admin/overview', { method: 'GET', cookie: customerCookie });
    assert.equal(adminApiRes.status, 401);

    const adminAssignRes = await callWorker(env, '/api/admin/orders/99999999-9999-4999-8999-999999999999/delivery', {
      method: 'PATCH',
      cookie: customerCookie,
      body: { orderStatus: 'out_for_delivery' },
    });
    assert.equal(adminAssignRes.status, 401);

    const qrListRes = await callWorker(env, '/api/qr/deliveries', { method: 'GET', cookie: customerCookie });
    assert.equal(qrListRes.status, 403);

    const qrLookupRes = await callWorker(env, '/api/qr/lookup', {
      method: 'POST',
      cookie: customerCookie,
      body: { type: 'order', refNumber: 'MED-TEST-1', name: 'Ramesh' },
    });
    assert.equal(qrLookupRes.status, 403);

    const qrCompleteRes = await callWorker(env, '/api/qr/complete', {
      method: 'POST',
      cookie: customerCookie,
      body: { type: 'order', refNumber: 'MED-TEST-1', name: 'Ramesh' },
    });
    assert.equal(qrCompleteRes.status, 403);

    // Static component hygiene checks
    const qrPassCardSrc = readFileSync(new URL('../src/components/QrPassCard.jsx', import.meta.url), 'utf8');
    assert.equal(/showScanLink|Open in Scan QR/i.test(qrPassCardSrc), false, 'End-user QrPassCard must be image-only without Scan QR link');

    const adminSrc = readFileSync(new URL('../src/pages/AdminConsolePage.jsx', import.meta.url), 'utf8');
    assert.equal(/\/scan-qr|Open Scan QR|Customer Handover QR/i.test(adminSrc), false, 'Admin Console must not contain QR scanner desk links or Customer Handover QR');

    const scanSrc = readFileSync(new URL('../src/pages/ScanQrPage.jsx', import.meta.url), 'utf8');
    assert.equal(/QrPassCard/.test(scanSrc), false, 'Delivery Partner ScanQrPage must not render customer QrPassCard passes');
  } finally {
    globalThis.fetch = origFetch;
  }
});
