import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import worker from '../worker/index.js';
import { hashPassword } from '../worker/lib/crypto.js';

const MIGRATION_0001 = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const MIGRATION_0002 = readFileSync(
  new URL('../migrations/0002_admin_portal.sql', import.meta.url),
  'utf8'
);

function createTestD1Database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);

  function wrapStatement(sql, boundParams = []) {
    return {
      bind(...params) {
        return wrapStatement(sql, params);
      },
      async first(columnName) {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...boundParams) ?? null;
        if (!row) return null;
        return columnName ? row[columnName] : row;
      },
      async all() {
        const stmt = sqlite.prepare(sql);
        const results = stmt.all(...boundParams);
        return { success: true, results, meta: { changes: 0 } };
      },
      async run() {
        const stmt = sqlite.prepare(sql);
        const info = stmt.run(...boundParams);
        return { success: true, results: [], meta: { changes: info.changes ?? 0 } };
      },
    };
  }

  return {
    sqlite,
    prepare(sql) {
      return wrapStatement(sql);
    },
    async batch(statements) {
      const results = [];
      for (const stmt of statements) {
        results.push(await stmt.run());
      }
      return results;
    },
  };
}

function createBaseEnv(db, overrides = {}) {
  return {
    DB: db,
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'unit-turnstile-secret',
    MAILJET_API_KEY: 'unit-mj-key',
    MAILJET_SECRET_KEY: 'unit-mj-secret',
    MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
    MAILJET_FROM_NAME: 'Medicsys Pharmacy',
    AUTH_SESSION_SECRET: 'unit-session-secret-0123456789abcdef',
    supabase_url: 'https://demo-project.supabase.co',
    supabase_api: 'sb_publishable_demo_public_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_secret_key',
    ASSETS: {
      async fetch(req) {
        const p = new URL(req.url).pathname;
        if (p === '/missing-subpage') {
          return new Response('Not Found', { status: 404 });
        }
        return new Response(`ASSET:${p}`, {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      },
    },
    ...overrides,
  };
}

async function callWorker(env, path, { method = 'GET', body, formData, cookie = '', headers = {} } = {}) {
  const hdrs = new Headers(headers);
  if (body !== undefined) hdrs.set('Content-Type', 'application/json');
  if (cookie) hdrs.set('Cookie', cookie);

  const req = new Request(`https://medicsyspharmacy.in${path}`, {
    method,
    headers: hdrs,
    body: formData || (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const response = await worker.fetch(req, env);
  const contentType = response.headers.get('Content-Type') || '';
  const data = contentType.includes('application/json') ? await response.json() : await response.text();
  return { response, data, setCookie: response.headers.get('Set-Cookie') };
}

async function seedUser(db, { email, phone, password = 'StrongPassword!9', fullName = 'Test User', emailVerified = 1 }) {
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO users (id, full_name, email, phone, password_hash, email_verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, fullName, email, phone, passwordHash, emailVerified, now, now)
    .run();
  return id;
}

async function seedAdmin(db, { email = 'admin@medicsyspharmacy.in', password = 'AdminStrongPassword!99', isActive = 1, lockedUntil = null, failedAttempts = 0 } = {}) {
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO admins (id, full_name, email, password_hash, role, is_active, failed_login_attempts, locked_until, created_at, updated_at)
       VALUES (?, 'Medicsys Admin', ?, ?, 'admin', ?, ?, ?, ?, ?)`
    )
    .bind(id, email, passwordHash, isActive, failedAttempts, lockedUntil, now, now)
    .run();
  return id;
}

// ============================================================================
// Worker Routing, Health, Config & D1 Adapter Tests
// ============================================================================

test('API Worker: routing, static assets fallback, unknown /api/* 404, and missing D1 503', async () => {
  const db = createTestD1Database();
  const env = createBaseEnv(db);

  const staticRes = await callWorker(env, '/robots.txt');
  assert.equal(staticRes.response.status, 200);
  assert.equal(staticRes.data, 'ASSET:/robots.txt');

  const noAssetsRes = await callWorker({ ...env, ASSETS: undefined }, '/robots.txt');
  assert.equal(noAssetsRes.response.status, 404);

  const unknownApi = await callWorker(env, '/api/does-not-exist');
  assert.equal(unknownApi.response.status, 404);
  assert.equal(unknownApi.data.ok, false);

  const healthFull = await callWorker(env, '/api/health');
  assert.equal(healthFull.response.status, 200);
  assert.deepEqual(healthFull.data, {
    ok: true,
    service: 'medicsys-pharmacy-api',
    d1Configured: true,
    turnstileConfigured: true,
    mailjetConfigured: true,
  });

  const healthMinimal = await callWorker({}, '/api/health');
  assert.equal(healthMinimal.response.status, 200);
  assert.deepEqual(healthMinimal.data, {
    ok: true,
    service: 'medicsys-pharmacy-api',
    d1Configured: false,
    turnstileConfigured: false,
    mailjetConfigured: false,
  });

  // Fallback from VITE_TURNSTILE_SITE_KEY to TURNSTILE_SITE_KEY
  const cfgFallback = await callWorker({ TURNSTILE_SITE_KEY: 'fallback-site-key' }, '/api/auth/config');
  assert.equal(cfgFallback.data.turnstileSiteKey, 'fallback-site-key');
  const adminCfgFallback = await callWorker({ TURNSTILE_SITE_KEY: 'fallback-site-key' }, '/api/admin/config');
  assert.equal(adminCfgFallback.data.turnstileSiteKey, 'fallback-site-key');

  // Missing DB binding fails cleanly with 503 on DB-backed routes
  const noDbAuth = await callWorker({}, '/api/auth/me');
  assert.equal(noDbAuth.response.status, 503);
  const noDbAdmin = await callWorker({}, '/api/admin/me');
  assert.equal(noDbAdmin.response.status, 503);
  assert.equal(noDbAdmin.response.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
});

test('API Worker: remote D1 HTTP REST adapter enforces credentials and executes queries', async () => {
  const missingCreds = await callWorker(
    { CLOUDFLARE_D1_USE_REMOTE_API: 'true' },
    '/api/auth/me'
  );
  assert.equal(missingCreds.response.status, 503);
  assert.match(missingCreds.data.error, /CLOUDFLARE_D1_USE_REMOTE_API/);

  const originalFetch = globalThis.fetch;
  const d1Calls = [];
  globalThis.fetch = async (url, init) => {
    const target = String(url);
    assert.ok(target.includes('/accounts/acct-1/d1/database/db-1/query'));
    assert.equal(init.headers.Authorization, 'Bearer cf-api-tok');
    const body = JSON.parse(init.body);
    d1Calls.push(body.sql);
    return new Response(
      JSON.stringify({ success: true, result: [{ success: true, results: [], meta: {} }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  try {
    const res = await callWorker(
      {
        CLOUDFLARE_D1_USE_REMOTE_API: 'true',
        CLOUDFLARE_ACCOUNT_ID: 'acct-1',
        CLOUDFLARE_D1_DATABASE_ID: 'db-1',
        CLOUDFLARE_API_TOKEN: 'cf-api-tok',
      },
      '/api/auth/me',
      { cookie: 'medicsys_session=remote-check-token' }
    );
    assert.equal(res.response.status, 200);
    assert.equal(res.data.authenticated, false);
    assert.ok(
      d1Calls.some((sql) => sql.includes('FROM sessions s') || sql.includes('CREATE TABLE IF NOT EXISTS users'))
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// Customer Auth API Comprehensive Edge-Case Tests
// ============================================================================

test('Auth API: signup rejects invalid fields, duplicate email/phone, and cleans up failed Mailjet OTP', async () => {
  const db = createTestD1Database();
  const env = createBaseEnv(db);
  await seedUser(db, { email: 'existing@example.com', phone: '+919999988888' });

  let failMailjet = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes('turnstile')) {
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }
    if (target.includes('mailjet')) {
      if (failMailjet) {
        return new Response(JSON.stringify({ ErrorMessage: 'Mailjet outage' }), { status: 500 });
      }
      return new Response(
        JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: 1 }] }] }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected fetch: ${target}`);
  };

  try {
    const invalidPayloads = [
      { fullName: 'A', email: 'new@example.com', phone: '9876543210', password: 'Password123', acceptedPolicies: true },
      { fullName: 'Alice Test', email: 'bad-email', phone: '9876543210', password: 'Password123', acceptedPolicies: true },
      { fullName: 'Alice Test', email: 'new@example.com', phone: '123', password: 'Password123', acceptedPolicies: true },
      { fullName: 'Alice Test', email: 'new@example.com', phone: '9876543210', password: 'short', acceptedPolicies: true },
      { fullName: 'Alice Test', email: 'new@example.com', phone: '9876543210', password: 'Password123', acceptedPolicies: false },
    ];

    for (const payload of invalidPayloads) {
      const bad = await callWorker(env, '/api/auth/signup/request-otp', {
        method: 'POST',
        body: { ...payload, turnstileToken: 'ok' },
      });
      assert.equal(bad.response.status, 400);
    }

    const dupEmail = await callWorker(env, '/api/auth/signup/request-otp', {
      method: 'POST',
      body: {
        fullName: 'Alice Test',
        email: 'EXISTING@example.com',
        phone: '9876500001',
        password: 'Password123',
        acceptedPolicies: true,
        turnstileToken: 'ok',
      },
    });
    assert.equal(dupEmail.response.status, 409);

    const dupPhone = await callWorker(env, '/api/auth/signup/request-otp', {
      method: 'POST',
      body: {
        fullName: 'Alice Test',
        email: 'fresh@example.com',
        phone: '09999988888',
        password: 'Password123',
        acceptedPolicies: true,
        turnstileToken: 'ok',
      },
    });
    assert.equal(dupPhone.response.status, 409);

    // Mailjet failure cleans up otp_challenges row so user can immediately retry!
    failMailjet = true;
    const mjFail = await callWorker(env, '/api/auth/signup/request-otp', {
      method: 'POST',
      body: {
        fullName: 'Alice Test',
        email: 'fresh@example.com',
        phone: '9876500002',
        password: 'Password123',
        acceptedPolicies: true,
        turnstileToken: 'ok',
      },
    });
    assert.equal(mjFail.response.status, 502);
    const leftChallenges = await db
      .prepare('SELECT COUNT(*) AS cnt FROM otp_challenges WHERE email = ?')
      .bind('fresh@example.com')
      .first();
    assert.equal(leftChallenges.cnt, 0);

    // Immediate retry succeeds once Mailjet recovers (not stuck on 429 cooldown)
    failMailjet = false;
    const retryOk = await callWorker(env, '/api/auth/signup/request-otp', {
      method: 'POST',
      body: {
        fullName: 'Alice Test',
        email: 'fresh@example.com',
        phone: '9876500002',
        password: 'Password123',
        acceptedPolicies: true,
        turnstileToken: 'ok',
      },
    });
    assert.equal(retryOk.response.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Auth API: OTP expiry, 5-attempt lockout, reuse prevention, and session expiry/rememberMe behavior', async () => {
  const db = createTestD1Database();
  const env = createBaseEnv(db);
  await seedUser(db, {
    email: 'unverified@example.com',
    phone: '+919111122222',
    password: 'StrongPassword!9',
    emailVerified: 0,
  });

  const sentOtps = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const target = String(url);
    if (target.includes('turnstile')) {
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }
    if (target.includes('mailjet')) {
      const parsed = JSON.parse(init.body);
      const otpMatch = parsed.Messages[0].TextPart.match(/\b(\d{6})\b/);
      sentOtps.push(otpMatch[1]);
      return new Response(
        JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: 2 }] }] }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected fetch: ${target}`);
  };

  try {
    // 1. Password login on unverified user returns 202 + requiresOtp + sends Mailjet OTP
    const unverifiedLogin = await callWorker(env, '/api/auth/login/password', {
      method: 'POST',
      body: {
        identifier: 'unverified@example.com',
        password: 'StrongPassword!9',
        turnstileToken: 'ok',
      },
    });
    assert.equal(unverifiedLogin.response.status, 202);
    assert.equal(unverifiedLogin.data.requiresOtp, true);
    assert.equal(sentOtps.length, 1);

    // 2. Verify with missing/invalid challenge or bad OTP format
    const badFormat = await callWorker(env, '/api/auth/login/verify-otp', {
      method: 'POST',
      body: { challengeId: unverifiedLogin.data.challengeId, otp: '12ab' },
    });
    assert.equal(badFormat.response.status, 400);

    const missingChallenge = await callWorker(env, '/api/auth/login/verify-otp', {
      method: 'POST',
      body: { challengeId: 'non-existent-id', otp: '123456' },
    });
    assert.equal(missingChallenge.response.status, 404);

    // 3. Exhaust 5 incorrect OTP attempts -> 6th attempt returns 429
    const wrongCode = sentOtps[0] === '000000' ? '999999' : '000000';
    for (let i = 0; i < 5; i += 1) {
      const attempt = await callWorker(env, '/api/auth/login/verify-otp', {
        method: 'POST',
        body: { challengeId: unverifiedLogin.data.challengeId, otp: wrongCode },
      });
      assert.equal(attempt.response.status, 400);
    }
    const lockedAttempt = await callWorker(env, '/api/auth/login/verify-otp', {
      method: 'POST',
      body: { challengeId: unverifiedLogin.data.challengeId, otp: sentOtps[0] },
    });
    assert.equal(lockedAttempt.response.status, 429);

    // 4. Expired OTP check (backdate created_at so cooldown passes, backdate expires_at)
    await db
      .prepare('UPDATE otp_challenges SET created_at = ?, consumed_at = ? WHERE id = ?')
      .bind('2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z', unverifiedLogin.data.challengeId)
      .run();

    const otpReq2 = await callWorker(env, '/api/auth/login/request-otp', {
      method: 'POST',
      body: { email: 'unverified@example.com', turnstileToken: 'ok' },
    });
    assert.equal(otpReq2.response.status, 200);

    await db
      .prepare('UPDATE otp_challenges SET expires_at = ? WHERE id = ?')
      .bind('2020-01-01T00:00:00.000Z', otpReq2.data.challengeId)
      .run();

    const expiredVerify = await callWorker(env, '/api/auth/login/verify-otp', {
      method: 'POST',
      body: { challengeId: otpReq2.data.challengeId, otp: sentOtps[1] },
    });
    assert.equal(expiredVerify.response.status, 400);
    assert.match(expiredVerify.data.error, /expired/i);

    // 5. Request fresh OTP after backdating created_at & verify with rememberMe: false (no Max-Age)
    await db
      .prepare('UPDATE otp_challenges SET created_at = ? WHERE id = ?')
      .bind('2020-01-01T00:00:00.000Z', otpReq2.data.challengeId)
      .run();

    const otpReq3 = await callWorker(env, '/api/auth/login/request-otp', {
      method: 'POST',
      body: { email: 'unverified@example.com', turnstileToken: 'ok' },
    });
    assert.equal(otpReq3.response.status, 200);

    const verifyOk = await callWorker(env, '/api/auth/login/verify-otp', {
      method: 'POST',
      body: { challengeId: otpReq3.data.challengeId, otp: sentOtps[2], rememberMe: false },
    });
    assert.equal(verifyOk.response.status, 200);
    assert.equal(verifyOk.data.user.emailVerified, true);
    assert.equal((verifyOk.setCookie || '').includes('Max-Age='), false);

    // Reusing consumed OTP fails
    const replay = await callWorker(env, '/api/auth/login/verify-otp', {
      method: 'POST',
      body: { challengeId: otpReq3.data.challengeId, otp: sentOtps[2] },
    });
    assert.equal(replay.response.status, 400);
    assert.match(replay.data.error, /already been used/i);

    // 6. Expired session is purged when checking /api/auth/me and /api/account/profile
    const cookie = (verifyOk.setCookie || '').split(';')[0];
    await db
      .prepare('UPDATE sessions SET expires_at = ?')
      .bind('2020-01-01T00:00:00.000Z')
      .run();

    const meExpired = await callWorker(env, '/api/auth/me', { cookie });
    assert.equal(meExpired.data.authenticated, false);
    const profUnauth = await callWorker(env, '/api/account/profile', {
      method: 'PUT',
      cookie,
      body: { fullName: 'Updated' },
    });
    assert.equal(profUnauth.response.status, 401);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Auth API: profile update enforces phone uniqueness and validates inputs', async () => {
  const db = createTestD1Database();
  const env = createBaseEnv(db);
  await seedUser(db, { email: 'u1@example.com', phone: '+919111111111', password: 'Password!1' });
  await seedUser(db, { email: 'u2@example.com', phone: '+919222222222', password: 'Password!2' });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('turnstile')) {
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  };

  try {
    const login = await callWorker(env, '/api/auth/login/password', {
      method: 'POST',
      body: { identifier: 'u1@example.com', password: 'Password!1', turnstileToken: 'ok' },
    });
    const cookie = (login.setCookie || '').split(';')[0];

    const badName = await callWorker(env, '/api/account/profile', {
      method: 'PUT',
      cookie,
      body: { fullName: 'X' },
    });
    assert.equal(badName.response.status, 400);

    const badPhone = await callWorker(env, '/api/account/profile', {
      method: 'PUT',
      cookie,
      body: { phone: 'abc' },
    });
    assert.equal(badPhone.response.status, 400);

    const collidePhone = await callWorker(env, '/api/account/profile', {
      method: 'PUT',
      cookie,
      body: { phone: '9222222222' },
    });
    assert.equal(collidePhone.response.status, 409);

    const okUpdate = await callWorker(env, '/api/account/profile', {
      method: 'PUT',
      cookie,
      body: {
        fullName: 'Raju Kumar',
        addressLine: 'Ward 2, Satanpur',
        city: 'Samastipur',
        state: 'Bihar',
        pincode: '848132',
        orderAlerts: false,
        healthTipsDigest: true,
      },
    });
    assert.equal(okUpdate.response.status, 200);
    assert.equal(okUpdate.data.user.orderAlerts, false);
    assert.equal(okUpdate.data.user.healthTipsDigest, true);
    assert.equal(okUpdate.data.user.pincode, '848132');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// Admin API & URL Guard Edge Cases
// ============================================================================

test('Admin API: URL guard methods, trailing slashes, SPA fallback, stale cookies, and deactivated admin isolation', async () => {
  const db = createTestD1Database();
  const env = createBaseEnv(db);
  await seedAdmin(db, { email: 'admin@medicsyspharmacy.in', password: 'AdminStrongPassword!99' });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes('turnstile')) {
      return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 });
    }
    if (target.includes('/rest/v1/')) {
      return new Response(JSON.stringify({ code: 'PGRST205', message: 'Could not find the table' }), {
        status: 404,
      });
    }
    throw new Error(`Unexpected fetch: ${target}`);
  };

  try {
    // Method guard on /admin page route
    const postAdminPage = await callWorker(env, '/admin', { method: 'POST' });
    assert.equal(postAdminPage.response.status, 405);

    // Trailing slash redirect unauthenticated
    const slashLogin = await callWorker(env, '/admin/login/');
    assert.equal(slashLogin.response.status, 302);
    assert.equal(slashLogin.response.headers.get('Location'), '/admin/login');

    // Stale cookie is cleared on /api/admin/me and /admin
    const staleMe = await callWorker(env, '/api/admin/me', { cookie: 'medicsys_admin_session=invalid-tok' });
    assert.equal(staleMe.data.authenticated, false);
    assert.match(staleMe.setCookie || '', /medicsys_admin_session=;.*Max-Age=0/);

    const stalePage = await callWorker(env, '/admin', { cookie: 'medicsys_admin_session=invalid-tok' });
    assert.equal(stalePage.response.status, 302);
    assert.match(stalePage.setCookie || '', /Max-Age=0/);

    // Valid login
    const login = await callWorker(env, '/api/admin/login', {
      method: 'POST',
      body: {
        email: 'admin@medicsyspharmacy.in',
        password: 'AdminStrongPassword!99',
        turnstileToken: 'ok',
      },
    });
    assert.equal(login.response.status, 200);
    const adminCookie = (login.setCookie || '').split(';')[0];

    // Authenticated /admin/login redirects to /admin
    const redirToConsole = await callWorker(env, '/admin/login', { cookie: adminCookie });
    assert.equal(redirToConsole.response.status, 302);
    assert.equal(redirToConsole.response.headers.get('Location'), '/admin');

    // Authenticated trailing slash redirects cleanly
    const slashProducts = await callWorker(env, '/admin/products/', { cookie: adminCookie });
    assert.equal(slashProducts.response.status, 302);
    assert.equal(slashProducts.response.headers.get('Location'), '/admin/products');

    // SPA 404 fallback serves /index.html with strict admin headers
    const spaFallbackEnv = createBaseEnv(db, {
      ASSETS: {
        async fetch(req) {
          const p = new URL(req.url).pathname;
          if (p === '/admin/products') return new Response('Not Found', { status: 404 });
          return new Response('SPA_INDEX_HTML', { status: 200 });
        },
      },
    });
    const spaRes = await callWorker(spaFallbackEnv, '/admin/products', { cookie: adminCookie });
    assert.equal(spaRes.response.status, 200);
    assert.equal(spaRes.data, 'SPA_INDEX_HTML');
    assert.equal(spaRes.response.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');

    // Overview gracefully reports tablesReady: false when Supabase tables aren't initialized
    const overview = await callWorker(env, '/api/admin/overview', { cookie: adminCookie });
    assert.equal(overview.response.status, 200);
    assert.equal(overview.data.supabase.tablesReady, false);

    // Unknown admin API route returns 404 when authenticated
    const unknownAdminApi = await callWorker(env, '/api/admin/unknown', { cookie: adminCookie });
    assert.equal(unknownAdminApi.response.status, 404);

    // Deactivating admin immediately invalidates active session!
    await db
      .prepare('UPDATE admins SET is_active = 0 WHERE email = ?')
      .bind('admin@medicsyspharmacy.in')
      .run();

    const afterDeactivate = await callWorker(env, '/api/admin/overview', { cookie: adminCookie });
    assert.equal(afterDeactivate.response.status, 401);
    assert.match(afterDeactivate.setCookie || '', /Max-Age=0/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Admin API: expired lockout clears on login, Supabase validation, FK 409, and image rollback on DB conflict', async () => {
  const db = createTestD1Database();
  const env = createBaseEnv(db);
  await seedAdmin(db, {
    email: 'admin@medicsyspharmacy.in',
    password: 'AdminStrongPassword!99',
    failedAttempts: 5,
    lockedUntil: '2020-01-01T00:00:00.000Z', // expired lockout
  });

  const uploadedPaths = new Set();
  let nextCategoryResult = 'ok';
  let nextCategoryDeleteResult = 'ok';
  let nextProductResult = 'ok';

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || 'GET').toUpperCase();

    if (target.includes('turnstile')) {
      return new Response(JSON.stringify({ success: true, action: 'admin_login' }), { status: 200 });
    }
    if (target.includes('/storage/v1/object/medicsys-catalog/')) {
      const objectPath = target.split('/storage/v1/object/medicsys-catalog/')[1];
      if (method === 'POST') {
        uploadedPaths.add(objectPath);
        return new Response(JSON.stringify({ Key: objectPath }), { status: 200 });
      }
      if (method === 'DELETE') {
        uploadedPaths.delete(objectPath);
        return new Response(JSON.stringify({ message: 'deleted' }), { status: 200 });
      }
    }
    if (target.includes('/rest/v1/categories')) {
      if (method === 'POST') {
        if (nextCategoryResult === 'conflict') {
          return new Response(JSON.stringify({ code: '23505', message: 'duplicate slug' }), { status: 409 });
        }
        const body = JSON.parse(init.body);
        return new Response(JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111', ...body }]), {
          status: 201,
        });
      }
      if (method === 'GET') {
        if (target.includes('99999999-9999-4999-8999-999999999999')) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        return new Response(
          JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111', name: 'Existing', slug: 'existing', image_path: 'categories/x.png' }]),
          { status: 200 }
        );
      }
      if (method === 'DELETE') {
        if (nextCategoryDeleteResult === 'fk') {
          return new Response(JSON.stringify({ code: '23503', message: 'foreign key violation' }), {
            status: 409,
          });
        }
        return new Response(null, { status: 204 });
      }
    }
    if (target.includes('/rest/v1/products')) {
      if (method === 'POST') {
        if (nextProductResult === 'conflict') {
          return new Response(JSON.stringify({ code: '23505', message: 'duplicate sku' }), { status: 409 });
        }
        const body = JSON.parse(init.body);
        return new Response(JSON.stringify([{ id: '22222222-2222-4222-8222-222222222222', ...body }]), {
          status: 201,
        });
      }
    }
    throw new Error(`Unexpected fetch: ${method} ${target}`);
  };

  try {
    const login = await callWorker(env, '/api/admin/login', {
      method: 'POST',
      body: {
        email: 'admin@medicsyspharmacy.in',
        password: 'AdminStrongPassword!99',
        turnstileToken: 'ok',
      },
    });
    assert.equal(login.response.status, 200);
    const cookie = (login.setCookie || '').split(';')[0];

    // Invalid category payloads
    const badCatName = await callWorker(env, '/api/admin/categories', {
      method: 'POST',
      cookie,
      body: { name: 'X' },
    });
    assert.equal(badCatName.response.status, 400);

    // Duplicate category rolls back uploaded storage image!
    nextCategoryResult = 'conflict';
    const catForm = new FormData();
    catForm.append('name', 'Ortho Care');
    catForm.append('imageFile', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'cat.png', { type: 'image/png' }));
    const dupCat = await callWorker(env, '/api/admin/categories', { method: 'POST', cookie, formData: catForm });
    assert.equal(dupCat.response.status, 409);
    assert.equal(uploadedPaths.size, 0, 'Duplicate category insert must roll back uploaded bucket image');
    nextCategoryResult = 'ok';

    // Delete category validation, 404, and FK 409
    assert.equal((await callWorker(env, '/api/admin/categories/not-a-uuid', { method: 'DELETE', cookie })).response.status, 400);
    assert.equal((await callWorker(env, '/api/admin/categories/99999999-9999-4999-8999-999999999999', { method: 'DELETE', cookie })).response.status, 404);

    nextCategoryDeleteResult = 'fk';
    const fkDel = await callWorker(env, '/api/admin/categories/11111111-1111-4111-8111-111111111111', {
      method: 'DELETE',
      cookie,
    });
    assert.equal(fkDel.response.status, 409);

    // Product validation errors
    const badProdCases = [
      { name: 'A', categoryId: '11111111-1111-4111-8111-111111111111', price: 10, imageUrl: '/images/a.svg' },
      { name: 'Valid Prod', categoryId: 'bad-uuid', price: 10, imageUrl: '/images/a.svg' },
      { name: 'Valid Prod', categoryId: '11111111-1111-4111-8111-111111111111', price: 0, imageUrl: '/images/a.svg' },
      { name: 'Valid Prod', categoryId: '11111111-1111-4111-8111-111111111111', price: 100, mrp: 80, imageUrl: '/images/a.svg' },
      { name: 'Valid Prod', categoryId: '11111111-1111-4111-8111-111111111111', price: 100, stockCount: -1, imageUrl: '/images/a.svg' },
      { name: 'Valid Prod', categoryId: '11111111-1111-4111-8111-111111111111', price: 100 }, // missing image
    ];
    for (const payload of badProdCases) {
      const res = await callWorker(env, '/api/admin/products', { method: 'POST', cookie, body: payload });
      assert.equal(res.response.status, 400);
    }

    // Non-existent category rolls back uploaded product image
    const missingCatProd = new FormData();
    missingCatProd.append('name', 'Orphan Tablet');
    missingCatProd.append('categoryId', '99999999-9999-4999-8999-999999999999');
    missingCatProd.append('price', '50');
    missingCatProd.append('imageFile', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'p.png', { type: 'image/png' }));
    const orphanRes = await callWorker(env, '/api/admin/products', { method: 'POST', cookie, formData: missingCatProd });
    assert.equal(orphanRes.response.status, 400);
    assert.equal(uploadedPaths.size, 0, 'Product creation with missing category must delete uploaded image');

    // Duplicate SKU rolls back uploaded product image
    nextProductResult = 'conflict';
    const dupSkuProd = new FormData();
    dupSkuProd.append('name', 'Dup Tablet');
    dupSkuProd.append('categoryId', '11111111-1111-4111-8111-111111111111');
    dupSkuProd.append('price', '50');
    dupSkuProd.append('sku', 'DUP-01');
    dupSkuProd.append('imageFile', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'p2.png', { type: 'image/png' }));
    const dupSkuRes = await callWorker(env, '/api/admin/products', { method: 'POST', cookie, formData: dupSkuProd });
    assert.equal(dupSkuRes.response.status, 409);
    assert.equal(uploadedPaths.size, 0, 'Duplicate SKU must delete uploaded image');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// Catalog & Checkout Edge-Case API Tests
// ============================================================================

test('Catalog & Orders API: Supabase live catalog, empty/error fallback, Satanpur boundaries, and preview mode', async () => {
  const originalFetch = globalThis.fetch;
  let supabaseMode = 'live';

  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    const method = String(init.method || 'GET').toUpperCase();

    if (target.includes('/rest/v1/categories')) {
      if (supabaseMode === 'empty') return new Response(JSON.stringify([]), { status: 200 });
      if (supabaseMode === 'missing-table') {
        return new Response(JSON.stringify({ code: '42P01', message: 'relation does not exist' }), { status: 404 });
      }
      if (supabaseMode === 'network-err') throw new Error('Connection refused');
      return new Response(
        JSON.stringify([
          { id: '11111111-1111-4111-8111-111111111111', name: 'Vitamins', slug: 'vitamins', display_order: 1, is_active: true },
        ]),
        { status: 200 }
      );
    }

    if (target.includes('/rest/v1/products')) {
      if (supabaseMode === 'empty') return new Response(JSON.stringify([]), { status: 200 });
      if (supabaseMode === 'missing-table') {
        return new Response(JSON.stringify({ code: '42P01', message: 'relation does not exist' }), { status: 404 });
      }
      if (supabaseMode === 'network-err') throw new Error('Connection refused');
      return new Response(
        JSON.stringify([
          {
            id: '22222222-2222-4222-8222-222222222222',
            category_id: '11111111-1111-4111-8111-111111111111',
            name: 'Live Zinc Capsule',
            slug: 'live-zinc-capsule',
            sku: 'ZINC-1',
            price: 125,
            mrp: 150,
            stock_count: 10,
            is_active: true,
          },
        ]),
        { status: 200 }
      );
    }

    if (target.includes('/rest/v1/orders') && method === 'POST') {
      if (supabaseMode === 'missing-orders-table') {
        return new Response(JSON.stringify({ code: 'PGRST205', message: 'Could not find the table orders' }), {
          status: 404,
        });
      }
      if (supabaseMode === 'db-fail') {
        return new Response(JSON.stringify({ message: 'Internal Postgres Error' }), { status: 500 });
      }
      const body = JSON.parse(init.body);
      return new Response(JSON.stringify([{ id: '33333333-3333-4333-8333-333333333333', ...body }]), {
        status: 201,
      });
    }

    if (target.includes('/rest/v1/order_items') && method === 'POST') {
      return new Response(null, { status: 201 });
    }

    throw new Error(`Unexpected fetch: ${method} ${target}`);
  };

  try {
    const supabaseEnv = {
      supabase_url: 'https://demo-project.supabase.co',
      supabase_api: 'sb_publishable_demo',
      SUPABASE_SECRET_KEY: 'sb_secret_demo',
    };

    // Live Supabase catalog enriches category productCount and exposes Razorpay status safely
    const live = await callWorker(supabaseEnv, '/api/catalog');
    assert.equal(live.response.status, 200);
    assert.equal(live.data.source, 'supabase');
    assert.equal(live.data.categories[0].productCount, 1);
    assert.equal(live.data.paymentConfig.razorpayConfigured, false);

    // Unconfigured Razorpay returns clean 503
    const unconfiguredRzp = await callWorker(supabaseEnv, '/api/payments/razorpay/order', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'pickup',
        items: [{ id: 'medicsys-daily-multivitamin', quantity: 1, price: 185 }],
      },
    });
    assert.equal(unconfiguredRzp.response.status, 503);

    // Empty / missing table / network error return empty admin-only catalog without hardcoded starter items
    for (const mode of ['empty', 'missing-table', 'network-err']) {
      supabaseMode = mode;
      const fb = await callWorker(supabaseEnv, '/api/catalog');
      assert.equal(fb.response.status, 200);
      assert.equal(fb.data.source, 'supabase');
      assert.equal(fb.data.categories.length, 0);
      assert.equal(fb.data.products.length, 0);
    }

    supabaseMode = 'live';

    // Order boundary & validation rejections
    const invalidOrderCases = [
      { customerName: 'A', customerPhone: '9876543210', fulfillmentType: 'pickup', paymentMethod: 'offline', items: [{ id: 'x', name: 'P', price: 10, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '123', fulfillmentType: 'pickup', paymentMethod: 'offline', items: [{ id: 'x', name: 'P', price: 10, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', customerEmail: 'bad', fulfillmentType: 'pickup', paymentMethod: 'offline', items: [{ id: 'x', name: 'P', price: 10, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'drone', paymentMethod: 'offline', items: [{ id: 'x', name: 'P', price: 10, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'pickup', paymentMethod: 'crypto', items: [{ id: 'x', name: 'P', price: 10, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'pickup', paymentMethod: 'offline', items: [] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'pickup', paymentMethod: 'offline', items: [{ id: 'x', name: 'P', price: 10, quantity: 100 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'pickup', paymentMethod: 'offline', items: [{ id: 'x', name: 'P', price: 0, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'pickup', paymentMethod: 'offline', items: [{ id: 'x', name: '', price: 10, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'delivery', paymentMethod: 'offline', villageName: 'Satanpur', addressLine: 'abc', distanceKm: 2, items: [{ id: 'x', name: 'P', price: 10, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'delivery', paymentMethod: 'offline', villageName: 'Satanpur', addressLine: 'Ward 5, Satanpur', distanceKm: 0, items: [{ id: 'x', name: 'P', price: 10, quantity: 1 }] },
      { customerName: 'Ramesh', customerPhone: '9876543210', fulfillmentType: 'delivery', paymentMethod: 'offline', villageName: 'Satanpur', addressLine: 'Ward 5, Satanpur', distanceKm: 15.01, items: [{ id: 'x', name: 'P', price: 10, quantity: 1 }] },
    ];

    for (const payload of invalidOrderCases) {
      const bad = await callWorker(supabaseEnv, '/api/orders', { method: 'POST', body: payload });
      assert.equal(bad.response.status, 400);
    }

    // Exact 5.0 km boundary in SATANPUR succeeds with FREE (₹0) delivery fee and authoritative Supabase price (₹125)
    const exact5Km = await callWorker(supabaseEnv, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'delivery',
        paymentMethod: 'offline',
        villageName: '  SATANPUR  ',
        addressLine: 'Ward 10, Satanpur',
        distanceKm: 5,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 1 }],
      },
    });
    assert.equal(exact5Km.response.status, 201);
    assert.equal(exact5Km.data.order.subtotalInr, 125); // Authoritative Supabase price overrides tampered price=1!
    assert.equal(exact5Km.data.order.deliveryFeeInr, 0);
    assert.equal(exact5Km.data.order.totalInr, 125);

    // Exact 15.0 km boundary charges (15 - 5) * ₹20 = ₹200 delivery fee
    const exact15Km = await callWorker(supabaseEnv, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Ramesh Kumar',
        customerPhone: '9876543210',
        fulfillmentType: 'delivery',
        paymentMethod: 'offline',
        villageName: 'Satanpur',
        addressLine: 'Ward 12, Outer Satanpur',
        distanceKm: 15,
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 1 }],
      },
    });
    assert.equal(exact15Km.response.status, 201);
    assert.equal(exact15Km.data.order.deliveryFeeInr, 200);
    assert.equal(exact15Km.data.order.totalInr, 325);

    // Preview mode when orders table not created yet
    supabaseMode = 'missing-orders-table';
    const previewRes = await callWorker(supabaseEnv, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Sita Devi',
        customerPhone: '9876543210',
        fulfillmentType: 'pickup',
        paymentMethod: 'offline',
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 125 }],
      },
    });
    assert.equal(previewRes.response.status, 201);
    assert.equal(previewRes.data.persistedToSupabase, false);

    // Real Supabase 500 error returns 502
    supabaseMode = 'db-fail';
    const errRes = await callWorker(supabaseEnv, '/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Sita Devi',
        customerPhone: '9876543210',
        fulfillmentType: 'pickup',
        paymentMethod: 'offline',
        items: [{ id: '22222222-2222-4222-8222-222222222222', quantity: 1, price: 125 }],
      },
    });
    assert.equal(errRes.response.status, 502);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// Migration Parity, Session Isolation, & Injection/Payload Resilience Tests
// ============================================================================

test('Database & Security: migrations are idempotent and match worker/lib/db.js schema', () => {
  const sqlite = new DatabaseSync(':memory:');
  // Running migrations twice must succeed idempotently
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);
  sqlite.exec(MIGRATION_0001);
  sqlite.exec(MIGRATION_0002);

  const tables = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    .all()
    .map((r) => r.name);
  assert.deepEqual(tables, ['admin_sessions', 'admins', 'otp_challenges', 'sessions', 'users']);

  const dbLibSource = readFileSync(new URL('../worker/lib/db.js', import.meta.url), 'utf8');
  for (const tbl of tables) {
    assert.ok(dbLibSource.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `worker/lib/db.js missing ${tbl}`);
  }
});

test('Security Isolation & Fuzzing: customer vs admin session separation, SQLi/XSS strings, and malformed JSON', async () => {
  const db = createTestD1Database();
  const env = createBaseEnv(db);
  await seedUser(db, { email: 'cust@example.com', phone: '+919800000001', password: 'CustPassword!1' });
  await seedAdmin(db, { email: 'boss@medicsyspharmacy.in', password: 'AdminPassword!1' });

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes('turnstile')) {
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }
    if (target.includes('/rest/v1/')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    throw new Error(`Unexpected fetch: ${target}`);
  };

  try {
    const custLogin = await callWorker(env, '/api/auth/login/password', {
      method: 'POST',
      body: { identifier: 'cust@example.com', password: 'CustPassword!1', turnstileToken: 'ok' },
    });
    const adminLogin = await callWorker(env, '/api/admin/login', {
      method: 'POST',
      body: { email: 'boss@medicsyspharmacy.in', password: 'AdminPassword!1', turnstileToken: 'ok' },
    });

    const custCookie = (custLogin.setCookie || '').split(';')[0];
    const adminCookie = (adminLogin.setCookie || '').split(';')[0];
    assert.ok(custCookie.startsWith('medicsys_session='));
    assert.ok(adminCookie.startsWith('medicsys_admin_session='));

    // Cross-role isolation: customer cannot access admin, admin cookie alone does not authenticate customer profile
    const custOnAdmin = await callWorker(env, '/api/admin/overview', { cookie: custCookie });
    assert.equal(custOnAdmin.response.status, 401);
    const adminOnCustomer = await callWorker(env, '/api/auth/me', { cookie: adminCookie });
    assert.equal(adminOnCustomer.data.authenticated, false);

    // Logging out customer leaves admin session intact
    await callWorker(env, '/api/auth/logout', { method: 'POST', cookie: custCookie });
    const adminStillValid = await callWorker(env, '/api/admin/overview', { cookie: adminCookie });
    assert.equal(adminStillValid.response.status, 200);

    // SQLi attempt in login identifier does not crash or bypass auth
    const sqliLogin = await callWorker(env, '/api/auth/login/password', {
      method: 'POST',
      body: { identifier: "' OR '1'='1", password: "' OR '1'='1", turnstileToken: 'ok' },
    });
    assert.equal(sqliLogin.response.status, 401);

    // Malformed JSON and non-object JSON rejected cleanly with 400
    for (const rawBody of ['{not-json', '["array"]', '"string"', '12345']) {
      const req = new Request('https://medicsyspharmacy.in/api/auth/login/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: rawBody,
      });
      const res = await worker.fetch(req, env);
      assert.equal(res.status, 400);
    }

    // Oversized payload >32KB rejected with 413
    const hugeReq = new Request('https://medicsyspharmacy.in/api/auth/login/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'a@b.com', password: 'x'.repeat(40000), turnstileToken: 'ok' }),
    });
    const hugeRes = await worker.fetch(hugeReq, env);
    assert.equal(hugeRes.status, 413);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
