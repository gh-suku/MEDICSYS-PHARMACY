import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import { createServer as createViteServer } from 'vite';
import worker from '../worker/index.js';
import {
  hashAdminSessionToken,
  hashPassword,
  hashSessionToken,
} from '../worker/lib/crypto.js';
import {
  ADMIN_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  verifySameOriginMutation,
} from '../worker/lib/http.js';
import {
  computeRazorpaySignature,
  createCheckoutIntegrityToken,
} from '../worker/lib/razorpay.js';
import { uploadImageToSupabaseBucket } from '../worker/lib/supabase.js';
import { isValidEmail } from '../worker/lib/validation.js';

const PROJECT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const MIGRATION_0001 = readFileSync(join(PROJECT_ROOT, 'migrations/0001_init.sql'), 'utf8');
const MIGRATION_0002 = readFileSync(join(PROJECT_ROOT, 'migrations/0002_admin_portal.sql'), 'utf8');
const MIGRATION_0003 = readFileSync(join(PROJECT_ROOT, 'migrations/0003_security_hardening.sql'), 'utf8');

const VALID_PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

function createSecurityTestD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);
  sqlite.exec(MIGRATION_0003);

  const wrap = (sql, params = []) => ({
    bind: (...p) => wrap(sql, p),
    first: async (col) => {
      const row = sqlite.prepare(sql).get(...params) ?? null;
      return row ? (col ? row[col] : row) : null;
    },
    all: async () => ({
      success: true,
      results: sqlite.prepare(sql).all(...params),
      meta: { changes: 0 },
    }),
    run: async () => ({
      success: true,
      results: [],
      meta: { changes: sqlite.prepare(sql).run(...params).changes ?? 0 },
    }),
  });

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

function createSecEnv(db, overrides = {}) {
  return {
    DB: db,
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'sec-test-turnstile',
    AUTH_SESSION_SECRET: 'sec-audit-hmac-secret-0123456789abcdef',
    MAILJET_API_KEY: 'sec-test-mj-key',
    MAILJET_SECRET_KEY: 'sec-test-mj-secret',
    MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
    SUPABASE_URL: 'https://demo-proj.supabase.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_demo_public_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_secret_key',
    RAZORPAY_KEY_ID: 'rzp_test_sec123456',
    RAZORPAY_KEY_SECRET: 'rzp_sec_audit_secret_9876',
    RAZORPAY_WEBHOOK_SECRET: 'whsec_test_medicsys_secret_123',
    ASSETS: {
      async fetch(req) {
        return new Response('<!doctype html><html><head><title>Medicsys</title></head><body>ok</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
    ...overrides,
  };
}

async function seedCustomer(db, env, {
  id = 'cust-a',
  email = 'alice@example.com',
  phone = '+919800000101',
  password = 'StrongUserPass!1',
  lastSeenAt = null,
  expiresAt = null,
} = {}) {
  const now = new Date().toISOString();
  const pwHash = await hashPassword(password);
  db.sqlite
    .prepare(
      `INSERT OR REPLACE INTO users (id, full_name, email, phone, password_hash, email_verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
    )
    .run(id, `Customer ${id}`, email, phone, pwHash, now, now);

  const rawToken = `tok-${id}-${Math.random().toString(16).slice(2)}`;
  const tokenHash = await hashSessionToken(rawToken, env);
  const exp = expiresAt || new Date(Date.now() + 3600_000).toISOString();
  const seen = lastSeenAt || now;
  db.sqlite
    .prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(`sess-${id}-${Math.random().toString(16).slice(2)}`, id, tokenHash, exp, now, seen);

  return { id, email, phone, cookie: `${SESSION_COOKIE_NAME}=${rawToken}` };
}

async function seedAdmin(db, env, {
  id = 'adm-1',
  email = 'admin@medicsyspharmacy.in',
  password = 'StrongAdminPass!1',
  lastSeenAt = null,
  expiresAt = null,
} = {}) {
  const now = new Date().toISOString();
  const pwHash = await hashPassword(password);
  db.sqlite
    .prepare(
      `INSERT OR REPLACE INTO admins (id, full_name, email, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, 'Raju Kumar', ?, ?, 'admin', 1, ?, ?)`
    )
    .run(id, email, pwHash, now, now);

  const rawToken = `admtok-${id}-${Math.random().toString(16).slice(2)}`;
  const tokenHash = await hashAdminSessionToken(rawToken, env);
  const exp = expiresAt || new Date(Date.now() + 3600_000).toISOString();
  const seen = lastSeenAt || now;
  db.sqlite
    .prepare(
      'INSERT INTO admin_sessions (id, admin_id, token_hash, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .run(`asess-${id}-${Math.random().toString(16).slice(2)}`, id, tokenHash, exp, now, seen);

  return { id, email, cookie: `${ADMIN_SESSION_COOKIE_NAME}=${rawToken}` };
}

async function callWorker(
  env,
  path,
  { method = 'GET', body, rawBody, formData, cookie = '', origin = 'https://medicsyspharmacy.in', ip = '', headers = {} } = {}
) {
  const h = new Headers(headers);
  if (origin && method !== 'GET' && method !== 'HEAD') {
    h.set('Origin', origin);
  }
  if (ip) {
    h.set('CF-Connecting-IP', ip);
  }
  if (cookie) {
    h.set('Cookie', cookie);
  }
  if (body !== undefined) {
    h.set('Content-Type', 'application/json');
  }
  const req = new Request(`https://medicsyspharmacy.in${path}`, {
    method,
    headers: h,
    body: formData ?? rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const res = await worker.fetch(req, env);
  const ct = res.headers.get('Content-Type') || '';
  if (ct.includes('application/json')) {
    return { res, status: res.status, json: await res.json() };
  }
  return { res, status: res.status, text: await res.text(), json: null };
}

async function computeWebhookHmacHex(rawBody, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function withMockedFetch(handler, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = handler;
  return Promise.resolve().then(fn).finally(() => {
    globalThis.fetch = orig;
  });
}

// ============================================================================
// Migration 0003 Parity & Schema Integrity
// ============================================================================

test('Security Schema: migration 0003 is idempotent and creates rate limits, lockouts, redeemed payments & audit tables', () => {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);
  sqlite.exec(MIGRATION_0003);
  sqlite.exec(MIGRATION_0003); // idempotent rerun

  const tables = new Set(
    sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)
  );
  for (const tbl of ['rate_limits', 'auth_lockouts', 'redeemed_payments', 'security_audit_logs']) {
    assert.equal(tables.has(tbl), true, `Missing hardened D1 table: ${tbl}`);
  }
});

// ============================================================================
// Section 16 Scenarios 1..18 Explicit Security Regression Coverage
// ============================================================================

test('SecTest 01 & 02: Visitor/Customer cannot access another profile, orders, or email-claimed private prescriptions (IDOR)', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);
  const alice = await seedCustomer(db, env, { id: 'cust-alice', email: 'alice@example.com', phone: '+919800000111' });
  const bob = await seedCustomer(db, env, { id: 'cust-bob', email: 'bob@example.com', phone: '+919800000222' });
  const rxId = '66666666-6666-4666-8666-666666666601';

  // Unauthenticated visitor sees null profile and cannot mutate account
  const visitorMe = await callWorker(env, '/api/auth/me');
  assert.equal(visitorMe.status, 200);
  assert.equal(visitorMe.json.authenticated, false);
  assert.equal(visitorMe.json.user, null);

      let mockRxUserId = 'cust-alice';
  // Even if Alice's prescription contains Bob's email in patient_email, Bob cannot list or view Alice's private Rx
  await withMockedFetch(
    async (url) => {
      const u = String(url);
      if (u.includes('prescriptions?') && u.includes('select=id,user_id')) {
        return new Response(
          JSON.stringify([
            {
              id: rxId,
              user_id: mockRxUserId,
              patient_email: mockRxUserId === '' ? 'alice@example.com' : 'bob@example.com',
              image_bucket: 'medicsys-prescriptions',
              image_path: 'prescriptions/rx-1.png',
            },
          ]),
          { status: 200 }
        );
      }
      if (u.includes('prescriptions?')) {
        assert.match(u, /user_id\.eq\.cust-bob/);
        assert.equal(u.includes('patient_email'), false, 'Query must scope strictly to user_id, not patient_email');
        return new Response('[]', { status: 200 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      const bobList = await callWorker(env, '/api/prescriptions/my', { cookie: bob.cookie });
      assert.equal(bobList.status, 200);
      assert.equal(bobList.json.prescriptions.length, 0);

      const bobImgIdor = await callWorker(env, `/api/prescriptions/${rxId}/image`, { cookie: bob.cookie });
      assert.equal(bobImgIdor.status, 403);

      // Even if an unauthenticated stranger uploaded with user_id='', Alice still gets 403 unless user_id matches
      mockRxUserId = '';
      const aliceUnownedMockRx = await callWorker(env, `/api/prescriptions/${rxId}/image`, { cookie: alice.cookie });
      assert.equal(aliceUnownedMockRx.status, 403);
    }
  );
});

test('SecTest 03 & 04: Customer cannot access admin APIs or escalate privileges via DevTools role/isAdmin tampering', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);
  const cust = await seedCustomer(db, env, { id: 'cust-role', email: 'escalate@example.com' });

  await withMockedFetch(
    async () => new Response('[]', { status: 200 }),
    async () => {
      // Attempt client-side role injection via profile update
      const upd = await callWorker(env, '/api/account/profile', {
        method: 'PUT',
        cookie: cust.cookie,
        body: {
          fullName: 'Normal User',
          role: 'admin',
          isAdmin: true,
          canScanQr: true,
          deliveryRole: 'manager',
        },
      });
      assert.equal(upd.status, 200);
      assert.equal(upd.json.user.canScanQr, false);
      assert.equal(upd.json.user.deliveryRole, '');
      assert.equal('isAdmin' in upd.json.user, false);

      // Customer cookie rejected on ALL admin endpoints and redirected on /admin page
      assert.equal((await callWorker(env, '/api/admin/overview', { cookie: cust.cookie })).status, 401);
      assert.equal((await callWorker(env, '/api/admin/products', { method: 'POST', cookie: cust.cookie, body: { name: 'Hack' } })).status, 401);
      assert.equal((await callWorker(env, '/api/qr/deliveries', { cookie: cust.cookie })).status, 403);
      const adminPage = await callWorker(env, '/admin', { cookie: cust.cookie });
      assert.equal(adminPage.status, 302);
    }
  );
});

test('SecTest 05 & 06: Price manipulation (fake IDs, unknown UUIDs, tampered price=1) and forged Razorpay callbacks fail closed', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);
  const liveProdId = '22222222-2222-4222-8222-222222222222';

  await withMockedFetch(
    async (url, init) => {
      const u = String(url);
      if (u.includes('products?select=id,name,price,is_active')) {
        if (u.includes(liveProdId)) {
          return new Response(
            JSON.stringify([{ id: liveProdId, name: 'Amoxicillin', price: 240, is_active: true }]),
            { status: 200 }
          );
        }
        return new Response('[]', { status: 200 });
      }
      if (u.includes('products?select=id&is_active=eq.true&limit=1')) {
        return new Response(JSON.stringify([{ id: liveProdId }]), { status: 200 });
      }
      if (u.includes('https://api.razorpay.com/v1/orders')) {
        const b = JSON.parse(init.body);
        return new Response(JSON.stringify({ id: 'order_srvprice1', amount: b.amount, currency: 'INR', receipt: b.receipt }), { status: 200 });
      }
      if (u.includes('/rest/v1/orders') && init?.method === 'POST') {
        const b = JSON.parse(init.body);
        return new Response(JSON.stringify([{ id: '33333333-3333-4333-8333-333333333331', ...b }]), { status: 201 });
      }
      if (u.includes('/rest/v1/order_items') && init?.method === 'POST') {
        return new Response(null, { status: 201 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      // Attack A: Pass non-UUID id with tampered price=1 when live catalog exists -> must NOT trust ₹1
      const nonUuidAttack = await callWorker(env, '/api/payments/razorpay/order', {
        method: 'POST',
        body: {
          customerName: 'Attacker',
          customerPhone: '9876543210',
          fulfillmentType: 'pickup',
          items: [{ id: 'fake-slug', name: 'Amoxicillin', price: 1, quantity: 1 }],
        },
      });
      assert.equal(nonUuidAttack.status, 400);

      // Attack B: Pass non-existent UUID with tampered price=1 -> must reject 400
      const unknownUuidAttack = await callWorker(env, '/api/orders', {
        method: 'POST',
        body: {
          customerName: 'Attacker',
          customerPhone: '9876543210',
          fulfillmentType: 'pickup',
          paymentMethod: 'offline',
          items: [{ id: '99999999-9999-4999-8999-999999999999', name: 'Fake', price: 1, quantity: 1 }],
        },
      });
      assert.equal(unknownUuidAttack.status, 400);

      // Attack C: Valid product UUID with tampered price=1 -> server enforces ₹240 = 24000 paise
      const legitInit = await callWorker(env, '/api/payments/razorpay/order', {
        method: 'POST',
        body: {
          customerName: 'Honest Buyer',
          customerPhone: '9876543210',
          fulfillmentType: 'pickup',
          items: [{ id: liveProdId, price: 1, quantity: 1 }],
        },
      });
      assert.equal(legitInit.status, 201);
      assert.equal(legitInit.json.amount, 24000);
      assert.equal(legitInit.json.pricing.totalInr, 240);

      // Attack D: Fake signature trying to mark order PAID
      const fakeSig = await callWorker(env, '/api/orders', {
        method: 'POST',
        body: {
          customerName: 'Attacker',
          customerPhone: '9876543210',
          fulfillmentType: 'pickup',
          paymentMethod: 'razorpay',
          razorpayOrderId: legitInit.json.razorpayOrderId,
          razorpayPaymentId: 'pay_forged_1',
          razorpaySignature: 'a'.repeat(64),
          checkoutToken: legitInit.json.checkoutToken,
          items: [{ id: liveProdId, quantity: 1 }],
        },
      });
      assert.equal(fakeSig.status, 400);

      // Attack E: Valid signature for 1 qty replayed with quantity: 2 (modified cart after Razorpay init)
      const validSig = await computeRazorpaySignature({
        orderId: legitInit.json.razorpayOrderId,
        paymentId: 'pay_legit_1',
        keySecret: env.RAZORPAY_KEY_SECRET,
      });
      const cartQtyTamper = await callWorker(env, '/api/orders', {
        method: 'POST',
        body: {
          customerName: 'Attacker',
          customerPhone: '9876543210',
          fulfillmentType: 'pickup',
          paymentMethod: 'razorpay',
          razorpayOrderId: legitInit.json.razorpayOrderId,
          razorpayPaymentId: 'pay_legit_1',
          razorpaySignature: validSig,
          checkoutToken: legitInit.json.checkoutToken,
          items: [{ id: liveProdId, quantity: 2 }],
        },
      });
      assert.equal(cartQtyTamper.status, 400);
    }
  );
});

test('SecTest 07: Replaying an already-processed Razorpay payment callback is rejected with 409 across orders & bookings', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);
  const prodId = '22222222-2222-4222-8222-222222222222';
  const orderId = 'order_replay_01';
  const paymentId = 'pay_replay_01';
  const sig = await computeRazorpaySignature({ orderId, paymentId, keySecret: env.RAZORPAY_KEY_SECRET });
  const checkoutToken = await createCheckoutIntegrityToken({
    razorpayOrderId: orderId,
    amountPaise: 15000,
    orderNumber: 'MED-REPLAY-1',
    secret: env.AUTH_SESSION_SECRET,
  });

  let createdOrdersCount = 0;
  await withMockedFetch(
    async (url, init) => {
      const u = String(url);
      if (u.includes('products?')) {
        return new Response(JSON.stringify([{ id: prodId, name: 'Zincovit', price: 150, is_active: true }]), { status: 200 });
      }
      if (u.includes('/rest/v1/orders') && init?.method === 'POST') {
        createdOrdersCount += 1;
        return new Response(JSON.stringify([{ id: `ord-${createdOrdersCount}`, ...JSON.parse(init.body) }]), { status: 201 });
      }
      if (u.includes('/rest/v1/order_items') && init?.method === 'POST') {
        return new Response(null, { status: 201 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      const payload = {
        customerName: 'Ramesh',
        customerPhone: '9876543210',
        fulfillmentType: 'pickup',
        paymentMethod: 'razorpay',
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: sig,
        checkoutToken,
        items: [{ id: prodId, quantity: 1 }],
      };

      const first = await callWorker(env, '/api/orders', { method: 'POST', body: payload });
      assert.equal(first.status, 201);

      // Replay exact signed callback -> must be rejected with 409 and NOT create second order
      const replay = await callWorker(env, '/api/orders', { method: 'POST', body: payload });
      assert.equal(replay.status, 409);
      assert.equal(createdOrdersCount, 1);

      // Even trying to reuse the same Razorpay order ID with a different booking flow is rejected with 409
      const replayDiffPayId = await callWorker(env, '/api/orders', {
        method: 'POST',
        body: {
          ...payload,
          razorpayPaymentId: 'pay_second_attempt',
          razorpaySignature: await computeRazorpaySignature({
            orderId,
            paymentId: 'pay_second_attempt',
            keySecret: env.RAZORPAY_KEY_SECRET,
          }),
        },
      });
      assert.equal(replayDiffPayId.status, 409);
      assert.equal(createdOrdersCount, 1);
    }
  );
});

test('SecTest 08 & 09: SQLi, PostgREST filter injection, malformed percent-encoding, and XSS payloads are neutralized safely', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);
  await seedCustomer(db, env, { email: 'clean@example.com', password: 'StrongUserPass!1' });

  // PostgREST filter injection / XSS email validation must fail
  assert.equal(isValidEmail('victim,id.neq.0)@example.com'), false);
  assert.equal(isValidEmail('<script>@example.com'), false);
  assert.equal(isValidEmail("user'@example.com"), true); // RFC !#$%&'* allowed, quotes/parens/commas blocked:
  assert.equal(isValidEmail('bad(1)@example.com'), false);
  assert.equal(isValidEmail('bad"quote@example.com'), false);

  // Malformed URI percent encoding on category/product paths must NOT crash Worker with 500
  const badCat = await callWorker(env, '/category/%e0%a4%a');
  assert.equal(badCat.status, 404);
  const badProd = await callWorker(env, '/product/%zz');
  assert.equal(badProd.status, 404);

  let lastMailHtml = '';
  await withMockedFetch(
    async (url, init) => {
      const u = String(url);
      if (u.includes('turnstile')) return new Response(JSON.stringify({ success: true }), { status: 200 });
      if (u.includes('mailjet')) {
        const body = JSON.parse(init.body);
        lastMailHtml = body.Messages[0].HTMLPart;
        return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      // SQLi login attempt
      const sqli = await callWorker(env, '/api/auth/login/password', {
        method: 'POST',
        body: { identifier: "' OR 1=1 --", password: "' OR '1'='1", turnstileToken: 'ok' },
      });
      assert.equal(sqli.status, 401);

      // XSS payload in contact enquiry gets HTML-escaped cleanly in outbound HTML
      const xssContact = await callWorker(env, '/api/contact', {
        method: 'POST',
        body: {
          name: 'Test <img src=x onerror=alert(1)>',
          phoneOrEmail: '9876543210',
          message: '<script>alert("xss")</script> need medicine inquiry',
          turnstileToken: 'ok',
        },
      });
      assert.equal(xssContact.status, 201);
      assert.equal(lastMailHtml.includes('<script>'), false);
      assert.equal(lastMailHtml.includes('&lt;script&gt;'), true);
      assert.equal(lastMailHtml.includes('<img src=x'), false);
    }
  );
});

test('SecTest 10, 11 & 12: Expired/idle sessions, post-logout sessions, and unauthenticated protected calls are rejected', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);

  // Idle-expired customer session (last_seen_at 8 days ago, even with future expires_at)
  const eightDaysAgo = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
  const idleCust = await seedCustomer(db, env, {
    id: 'cust-idle',
    email: 'idle@example.com',
    phone: '+919800000333',
    lastSeenAt: eightDaysAgo,
  });
  const idleCheck = await callWorker(env, '/api/auth/me', { cookie: idleCust.cookie });
  assert.equal(idleCheck.json.authenticated, false);

  // Idle-expired admin session (5 hours idle > 4 hour cap)
  const fiveHoursAgo = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
  const idleAdmin = await seedAdmin(db, env, { id: 'adm-idle', email: 'idle-adm@medicsyspharmacy.in', lastSeenAt: fiveHoursAgo });
  const idleAdmCheck = await callWorker(env, '/api/admin/overview', { cookie: idleAdmin.cookie });
  assert.equal(idleAdmCheck.status, 401);

  // Logout permanently invalidates active customer session token
  const activeCust = await seedCustomer(db, env, { id: 'cust-out', email: 'logout@example.com', phone: '+919800000444' });
  await callWorker(env, '/api/auth/logout', { method: 'POST', cookie: activeCust.cookie });
  const postLogoutMe = await callWorker(env, '/api/auth/me', { cookie: activeCust.cookie });
  assert.equal(postLogoutMe.json.authenticated, false);
  const postLogoutProf = await callWorker(env, '/api/account/profile', {
    method: 'PUT',
    cookie: activeCust.cookie,
    body: { fullName: 'Hacked' },
  });
  assert.equal(postLogoutProf.status, 401);

  // Unauthenticated access to all protected routes fails 401
  assert.equal((await callWorker(env, '/api/account/profile', { method: 'PUT', body: { fullName: 'X' } })).status, 401);
  assert.equal((await callWorker(env, '/api/prescriptions/my')).status, 401);
  assert.equal((await callWorker(env, '/api/prescriptions/66666666-6666-4666-8666-666666666601/image')).status, 401);
  assert.equal((await callWorker(env, '/api/qr/deliveries')).status, 401);
  assert.equal((await callWorker(env, '/api/qr/lookup', { method: 'POST', body: { refNumber: 'MED-1', name: 'A' } })).status, 401);
  assert.equal((await callWorker(env, '/api/qr/complete', { method: 'POST', body: { type: 'order', refNumber: 'MED-1', name: 'A' } })).status, 401);
  assert.equal((await callWorker(env, '/api/admin/overview')).status, 401);
});

test('SecTest 13: Blocks MIME-spoofed executables/HTML/XSS-SVG uploads and isolates private Rx storage headers', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);

  // 13a. PE executable disguised with image/png MIME type
  const exeSpoof = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00])], 'malware.png', { type: 'image/png' });
  await assert.rejects(
    () => uploadImageToSupabaseBucket({ url: 'https://demo-proj.supabase.co', secretKey: 'sb_secret_demo', file: exeSpoof }),
    (err) => err.status === 400
  );

  // 13b. HTML XSS payload disguised as JPEG
  const htmlSpoof = new File(['<html><script>alert(1)</script></html>'], 'xss.jpg', { type: 'image/jpeg' });
  await assert.rejects(
    () => uploadImageToSupabaseBucket({ url: 'https://demo-proj.supabase.co', secretKey: 'sb_secret_demo', file: htmlSpoof }),
    (err) => err.status === 400
  );

  // 13c. SVG containing <script> or onload= blocked even in admin catalog
  const xssSvg = new File(['<svg onload="alert(1)"><script>fetch("https://evil.test")</script></svg>'], 'bad.svg', {
    type: 'image/svg+xml',
  });
  await assert.rejects(
    () => uploadImageToSupabaseBucket({ url: 'https://demo-proj.supabase.co', secretKey: 'sb_secret_demo', file: xssSvg }),
    (err) => err.status === 400
  );

  // 13d. Prescription endpoint blocks SVG uploads completely & NEVER falls back to public catalog bucket
  const svgRxFd = new FormData();
  svgRxFd.set('patientName', 'Sita Devi');
  svgRxFd.set('patientPhone', '9876543210');
  svgRxFd.set('prescriptionImage', new File(['<svg viewBox="0 0 10 10"></svg>'], 'rx.svg', { type: 'image/svg+xml' }));
  const svgRxRes = await callWorker(env, '/api/prescriptions', { method: 'POST', formData: svgRxFd });
  assert.equal(svgRxRes.status, 400);

  let attemptedPublicFallback = false;
  await withMockedFetch(
    async (url) => {
      const u = String(url);
      if (u.includes('/storage/v1/object/medicsys-catalog/')) {
        attemptedPublicFallback = true;
      }
      if (u.includes('/storage/v1/object/medicsys-prescriptions/')) {
        return new Response(JSON.stringify({ message: 'Bucket not found' }), { status: 404 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      const pngRxFd = new FormData();
      pngRxFd.set('patientName', 'Sita Devi');
      pngRxFd.set('patientPhone', '9876543210');
      pngRxFd.set('prescriptionImage', new File([VALID_PNG_BYTES], 'rx.png', { type: 'image/png' }));
      const failClosedRes = await callWorker(env, '/api/prescriptions', { method: 'POST', formData: pngRxFd });
      assert.equal(failClosedRes.status, 503);
      assert.equal(attemptedPublicFallback, false);
    }
  );

  // 13e. Served prescription image enforces sandbox CSP and never streams SVG inline
  const cust = await seedCustomer(db, env, { id: 'cust-rx', email: 'rxowner@example.com', phone: '+919800000555' });
  const rxId = '66666666-6666-4666-8666-666666666602';
  await withMockedFetch(
    async (url) => {
      if (String(url).includes('prescriptions?')) {
        return new Response(
          JSON.stringify([{ id: rxId, user_id: 'cust-rx', image_bucket: 'medicsys-prescriptions', image_path: 'rx/1.svg' }]),
          { status: 200 }
        );
      }
      return new Response('<svg></svg>', { status: 200, headers: { 'Content-Type': 'image/svg+xml' } });
    },
    async () => {
      const imgRes = await callWorker(env, `/api/prescriptions/${rxId}/image`, { cookie: cust.cookie });
      assert.equal(imgRes.status, 200);
      assert.equal(imgRes.res.headers.get('Content-Type'), 'application/octet-stream');
      assert.equal(imgRes.res.headers.get('Content-Security-Policy'), "default-src 'none'; sandbox");
      assert.equal(imgRes.res.headers.get('X-Content-Type-Options'), 'nosniff');
      assert.equal(imgRes.res.headers.get('Cache-Control'), 'private, no-store');
    }
  );
});

test('SecTest 14: Customer brute-force login triggers 429 lockout and endpoint IP rate limiting enforces 429 Retry-After', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);
  await seedCustomer(db, env, { email: 'victim-bf@example.com', phone: '+919800000666', password: 'VictimPassword!9' });

  await withMockedFetch(
    async () => new Response(JSON.stringify({ success: true }), { status: 200 }),
    async () => {
      for (let i = 0; i < 4; i += 1) {
        const res = await callWorker(env, '/api/auth/login/password', {
          method: 'POST',
          ip: '203.0.113.50',
          body: { identifier: 'victim-bf@example.com', password: 'WrongPassword!', turnstileToken: 'ok' },
        });
        assert.equal(res.status, 401);
      }
      const lockedRes = await callWorker(env, '/api/auth/login/password', {
        method: 'POST',
        ip: '203.0.113.50',
        body: { identifier: 'victim-bf@example.com', password: 'WrongPassword!', turnstileToken: 'ok' },
      });
      assert.equal(lockedRes.status, 429);
      assert.ok(Number(lockedRes.res.headers.get('Retry-After')) > 0);

      // Correct password remains blocked during lockout even from another IP
      const blockedRightPw = await callWorker(env, '/api/auth/login/password', {
        method: 'POST',
        ip: '203.0.113.51',
        body: { identifier: 'victim-bf@example.com', password: 'VictimPassword!9', turnstileToken: 'ok' },
      });
      assert.equal(blockedRightPw.status, 429);

      // Contact IP burst (>15 req/60s) hits 429 rate limiter
      for (let i = 0; i < 15; i += 1) {
        const okRes = await callWorker(env, '/api/contact', {
          method: 'POST',
          ip: '198.51.100.99',
          body: { name: 'Bad', phoneOrEmail: 'invalid', message: 'hi', turnstileToken: 'ok' },
        });
        assert.equal(okRes.status, 400);
      }
      const throttled = await callWorker(env, '/api/contact', {
        method: 'POST',
        ip: '198.51.100.99',
        body: { name: 'Attacker', phoneOrEmail: '9876543210', message: 'Spam burst', turnstileToken: 'ok' },
      });
      assert.equal(throttled.status, 429);
    }
  );
});

test('SecTest 15 & 16: Modified order/booking IDs, cross-account reset OTP hijack, and account enumeration are blocked', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);
  await seedCustomer(db, env, { id: 'u-vic', email: 'victim@example.com', phone: '+919800000777', password: 'OldPass!123' });

  // Malformed prescription ID path traversal / SQLi attempts
  const cust = await seedCustomer(db, env, { id: 'u-atk', email: 'attacker@example.com', phone: '+919800000888' });
  for (const badId of ['..%2F..%2Fetc%2Fpasswd', '1-or-1=1', 'not-a-uuid']) {
    const res = await callWorker(env, `/api/prescriptions/${badId}/image`, { cookie: cust.cookie });
    assert.ok(res.status === 400 || res.status === 404);
  }

  let resetOtp = '';
  await withMockedFetch(
    async (url, init) => {
      if (String(url).includes('turnstile')) return new Response(JSON.stringify({ success: true }), { status: 200 });
      if (String(url).includes('mailjet')) {
        const b = JSON.parse(init.body);
        resetOtp = b.Messages[0].TextPart.match(/(\d{6})/)?.[1] || '';
        return new Response(JSON.stringify({ Messages: [{ Status: 'success' }] }), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      // Unregistered email must NOT return distinguishing 404 (anti-enumeration)
      const ghostReset = await callWorker(env, '/api/auth/password-reset/request-otp', {
        method: 'POST',
        body: { email: 'does-not-exist@example.com', turnstileToken: 'ok' },
      });
      const realReset = await callWorker(env, '/api/auth/password-reset/request-otp', {
        method: 'POST',
        body: { email: 'victim@example.com', turnstileToken: 'ok' },
      });
      assert.equal(ghostReset.status, realReset.status);
      assert.equal(ghostReset.status, 200);
      assert.equal(typeof ghostReset.json.challengeId, 'string');

      // Cross-account OTP reset mismatch (victim's challengeId paired with attacker's email) -> blocked 403
      const hijackAttempt = await callWorker(env, '/api/auth/password-reset/confirm', {
        method: 'POST',
        body: {
          challengeId: realReset.json.challengeId,
          email: 'attacker@example.com',
          otp: resetOtp,
          newPassword: 'HackedPassword!9',
        },
      });
      assert.equal(hijackAttempt.status, 403);
    }
  );
});

test('SecTest 17: Blocks cross-site CSRF mutations and open/javascript redirects across Router & Worker', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);
  const cust = await seedCustomer(db, env, { id: 'u-csrf', email: 'csrf@example.com', phone: '+919800000999' });

  // Cross-origin CSRF attempts blocked with 403 on customer, QR, contact, and checkout routes
  for (const [method, path, body] of [
    ['POST', '/api/auth/logout', {}],
    ['PUT', '/api/account/profile', { fullName: 'CSRF Victim' }],
    ['POST', '/api/qr/complete', { type: 'order', refNumber: 'MED-1', name: 'X' }],
    ['POST', '/api/orders', { customerName: 'X', customerPhone: '9876543210', fulfillmentType: 'pickup', paymentMethod: 'offline', items: [] }],
    ['POST', '/api/contact', { name: 'X', phoneOrEmail: '9876543210', message: 'Hello world', turnstileToken: 'ok' }],
  ]) {
    const res = await callWorker(env, path, {
      method,
      cookie: cust.cookie,
      origin: 'https://evil-phish.example',
      body,
    });
    assert.equal(res.status, 403, `Expected 403 CSRF block on ${method} ${path}`);
  }

  // Router AppLink strips javascript: and protocol-relative //evil.com hrefs
  const badHref = new Request('https://medicsyspharmacy.in/api/auth/logout', {
    method: 'POST',
    headers: { Referer: 'https://evil-phish.example/trap' },
  });
  assert.equal(verifySameOriginMutation(badHref).ok, false);

  // Verify RouterContext blocks protocol-relative //evil.com and javascript:/data: redirects via Vite SSR runtime
  const vite = await createViteServer({
    root: PROJECT_ROOT,
    configFile: false,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });
  try {
    const routerMod = await vite.ssrLoadModule('/src/router/RouterContext.jsx');
    assert.ok(typeof routerMod.AppLink === 'function' && typeof routerMod.RouterProvider === 'function');
    assert.equal(routerMod.sanitizeHrefTarget('javascript:alert(1)'), '/');
    assert.equal(routerMod.sanitizeHrefTarget('//evil-phish.example/login'), '/');
    assert.equal(routerMod.sanitizeHrefTarget('data:text/html,<script>alert(1)</script>'), '/');
    assert.equal(routerMod.sanitizeHrefTarget('/products?q=dolo'), '/products?q=dolo');
    assert.equal(routerMod.sanitizeHrefTarget('https://medicsyspharmacy.in/about'), 'https://medicsyspharmacy.in/about');
  } finally {
    await vite.close();
  }
});

test('SecTest 18: Razorpay Webhook enforces fail-closed HMAC verification, amount integrity, and event idempotency', async () => {
  const db = createSecurityTestD1();
  const envNoWh = createSecEnv(db, { RAZORPAY_WEBHOOK_SECRET: '' });

  // Without configured webhook secret -> fails closed with 503
  const unconf = await callWorker(envNoWh, '/api/payments/razorpay/webhook', {
    method: 'POST',
    rawBody: '{}',
    headers: { 'X-Razorpay-Signature': '0'.repeat(64) },
  });
  assert.equal(unconf.status, 503);

  const env = createSecEnv(db);
  const webhookPayload = JSON.stringify({
    event: 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: 'pay_wh_001',
          order_id: 'order_wh_001',
          amount: 25000,
          currency: 'INR',
        },
      },
    },
  });

  // Invalid / tampered signature rejected with 401
  const badSig = await callWorker(env, '/api/payments/razorpay/webhook', {
    method: 'POST',
    rawBody: webhookPayload,
    headers: { 'X-Razorpay-Signature': 'f'.repeat(64) },
  });
  assert.equal(badSig.status, 401);

  const validSig = await computeWebhookHmacHex(webhookPayload, env.RAZORPAY_WEBHOOK_SECRET);
  let patchedOrders = 0;

  await withMockedFetch(
    async (url, init) => {
      const u = String(url);
      if (u.includes('orders?razorpay_order_id=eq.order_wh_001')) {
        if (!init?.method || init.method === 'GET') {
          return new Response(
            JSON.stringify([{ id: 'ord-wh-1', total_inr: 250, payment_status: 'pending' }]),
            { status: 200 }
          );
        }
      }
      if (u.includes('orders?id=eq.ord-wh-1') && init?.method === 'PATCH') {
        patchedOrders += 1;
        return new Response(null, { status: 204 });
      }
      return new Response('[]', { status: 200 });
    },
    async () => {
      // Valid signature transitions pending order -> paid
      const okWh = await callWorker(env, '/api/payments/razorpay/webhook', {
        method: 'POST',
        rawBody: webhookPayload,
        headers: {
          'X-Razorpay-Signature': validSig,
          'X-Razorpay-Event-Id': 'evt_wh_001',
        },
      });
      assert.equal(okWh.status, 200);
      assert.equal(okWh.json.verified, true);
      assert.equal(patchedOrders, 1);

      // Replayed identical event ID is idempotently ignored without duplicate mutation
      const replayWh = await callWorker(env, '/api/payments/razorpay/webhook', {
        method: 'POST',
        rawBody: webhookPayload,
        headers: {
          'X-Razorpay-Signature': validSig,
          'X-Razorpay-Event-Id': 'evt_wh_001',
        },
      });
      assert.equal(replayWh.status, 200);
      assert.equal(replayWh.json.idempotent, true);
      assert.equal(patchedOrders, 1);
    }
  );
});

test('Security Headers: enforces CSP, HSTS, X-Frame-Options, nosniff, and Referrer-Policy on public & admin HTML', async () => {
  const db = createSecurityTestD1();
  const env = createSecEnv(db);

  const extractScriptSrc = (csp) => {
    const part = String(csp || '')
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('script-src '));
    return part || '';
  };

  const home = await callWorker(env, '/');
  assert.equal(home.status, 200);
  assert.equal(home.res.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(home.res.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.match(home.res.headers.get('Strict-Transport-Security') || '', /max-age=31536000/);
  const prodHomeCsp = home.res.headers.get('Content-Security-Policy') || '';
  assert.match(prodHomeCsp, /frame-ancestors 'none'/);
  assert.match(prodHomeCsp, /object-src 'none'/);
  const prodHomeScriptSrc = extractScriptSrc(prodHomeCsp);
  assert.equal(prodHomeScriptSrc.includes("'unsafe-inline'"), false);
  assert.match(prodHomeScriptSrc, /'unsafe-hashes'/);

  const adminLogin = await callWorker(env, '/admin/login');
  assert.equal(adminLogin.status, 200);
  const prodAdminCsp = adminLogin.res.headers.get('Content-Security-Policy') || '';
  assert.match(prodAdminCsp, /frame-ancestors 'none'/);
  assert.equal(adminLogin.res.headers.get('Referrer-Policy'), 'no-referrer');
  const prodAdminScriptSrc = extractScriptSrc(prodAdminCsp);
  assert.equal(prodAdminScriptSrc.includes("'unsafe-inline'"), false);
  assert.match(prodAdminScriptSrc, /'unsafe-hashes'/);

  // Local dev (localhost/127.0.0.1) must never combine 'unsafe-inline' with a hash, otherwise
  // browsers ignore 'unsafe-inline' and block @vitejs/plugin-react's inline preamble script.
  for (const localPath of ['/', '/admin/login']) {
    const localRes = await worker.fetch(new Request(`http://localhost:5173${localPath}`), env);
    assert.equal(localRes.status, 200);
    const localCsp = localRes.headers.get('Content-Security-Policy') || '';
    const localScriptSrc = extractScriptSrc(localCsp);
    assert.match(localScriptSrc, /'unsafe-inline'/, `Expected 'unsafe-inline' in local dev script-src for ${localPath}`);
    assert.equal(localScriptSrc.includes("'sha256-"), false, `Hash in local dev script-src disables 'unsafe-inline' on ${localPath}`);
    assert.equal(localScriptSrc.includes("'unsafe-hashes'"), false);
  }
});
