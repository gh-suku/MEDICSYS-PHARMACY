import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';

const MIGRATION_SQL = readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');

/**
 * Minimal in-memory Cloudflare D1 adapter backed by Node 24's node:sqlite.
 */
function createTestD1Database() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(MIGRATION_SQL);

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

function createTestEnv(db) {
  return {
    DB: db,
    VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: 'test-turnstile-secret',
    MAILJET_API_KEY: 'test-mj-key',
    MAILJET_SECRET_KEY: 'test-mj-secret',
    MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
    MAILJET_FROM_NAME: 'Medicsys Pharmacy',
    AUTH_SESSION_SECRET: 'test-session-secret-0123456789abcdef',
  };
}

function extractCookieValue(setCookieHeader) {
  if (!setCookieHeader) return '';
  return setCookieHeader.split(';')[0];
}

async function callApi(env, path, { method = 'GET', body, cookie = '' } = {}) {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (cookie) {
    headers.set('Cookie', cookie);
  }
  const request = new Request(`https://medicsyspharmacy.in${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const response = await worker.fetch(request, env);
  const data = await response.json();
  return { response, data, setCookie: response.headers.get('Set-Cookie') };
}

test('Full signup -> Mailjet OTP -> D1 session -> login -> password reset flow', async () => {
  const db = createTestD1Database();
  const env = createTestEnv(db);
  const sentEmails = [];
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (url, init) => {
    const target = String(url);
    if (target.startsWith('https://challenges.cloudflare.com/turnstile/v0/siteverify')) {
      const parsed = JSON.parse(init.body);
      const valid = parsed.response === 'valid-turnstile-token';
      return new Response(
        JSON.stringify(
          valid
            ? { success: true, hostname: 'medicsyspharmacy.in' }
            : { success: false, 'error-codes': ['invalid-input-response'] }
        ),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (target.startsWith('https://api.mailjet.com/v3.1/send')) {
      const parsed = JSON.parse(init.body);
      const msg = parsed.Messages[0];
      const otpMatch = msg.TextPart.match(/\b(\d{6})\b/);
      sentEmails.push({
        to: msg.To[0].Email,
        subject: msg.Subject,
        otp: otpMatch ? otpMatch[1] : null,
        authHeader: init.headers.Authorization,
      });
      return new Response(
        JSON.stringify({
          Messages: [{ Status: 'success', To: [{ Email: msg.To[0].Email, MessageID: 12345 }] }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Unexpected external fetch: ${target}`);
  };

  try {
    // 1. Health & config endpoints
    const health = await callApi(env, '/api/health');
    assert.equal(health.response.status, 200);
    assert.equal(health.data.d1Configured, true);
    assert.equal(health.data.turnstileConfigured, true);
    assert.equal(health.data.mailjetConfigured, true);

    const cfg = await callApi(env, '/api/auth/config');
    assert.equal(cfg.data.turnstileSiteKey, '1x00000000000000000000AA');

    // 2. Reject invalid Turnstile token on signup
    const badTurnstile = await callApi(env, '/api/auth/signup/request-otp', {
      method: 'POST',
      body: {
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        phone: '9876543210',
        password: 'StrongPassword123',
        acceptedPolicies: true,
        turnstileToken: 'bad-token',
      },
    });
    assert.equal(badTurnstile.response.status, 400);
    assert.equal(sentEmails.length, 0);

    // 3. Request signup OTP (sends Mailjet email)
    const reqOtp = await callApi(env, '/api/auth/signup/request-otp', {
      method: 'POST',
      body: {
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        phone: '9876543210',
        password: 'StrongPassword123',
        acceptedPolicies: true,
        turnstileToken: 'valid-turnstile-token',
      },
    });
    assert.equal(reqOtp.response.status, 200);
    assert.ok(reqOtp.data.challengeId);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'aarav@example.com');
    assert.match(sentEmails[0].otp, /^\d{6}$/);

    // 4. Enforce resend cooldown (429)
    const tooFast = await callApi(env, '/api/auth/signup/request-otp', {
      method: 'POST',
      body: {
        fullName: 'Aarav Sharma',
        email: 'aarav@example.com',
        phone: '9876543210',
        password: 'StrongPassword123',
        acceptedPolicies: true,
        turnstileToken: 'valid-turnstile-token',
      },
    });
    assert.equal(tooFast.response.status, 429);

    // 5. Wrong OTP increments attempts and rejects
    const wrongOtp = await callApi(env, '/api/auth/signup/verify-otp', {
      method: 'POST',
      body: {
        challengeId: reqOtp.data.challengeId,
        otp: sentEmails[0].otp === '000000' ? '999999' : '000000',
      },
    });
    assert.equal(wrongOtp.response.status, 400);
    assert.match(wrongOtp.data.error, /4 attempts remaining/);

    // 6. Correct OTP creates verified user in D1 and sets HttpOnly session cookie
    const verified = await callApi(env, '/api/auth/signup/verify-otp', {
      method: 'POST',
      body: {
        challengeId: reqOtp.data.challengeId,
        otp: sentEmails[0].otp,
        rememberMe: true,
      },
    });
    assert.equal(verified.response.status, 201);
    assert.equal(verified.data.user.email, 'aarav@example.com');
    assert.equal(verified.data.user.phone, '+919876543210');
    assert.equal(verified.data.user.emailVerified, true);
    assert.equal('password_hash' in verified.data.user, false);
    const cookie1 = extractCookieValue(verified.setCookie);
    assert.ok(cookie1.startsWith('medicsys_session='));

    // 7. Authenticated /api/auth/me and profile update in D1
    const me1 = await callApi(env, '/api/auth/me', { cookie: cookie1 });
    assert.equal(me1.data.authenticated, true);
    assert.equal(me1.data.user.fullName, 'Aarav Sharma');

    const profileUpdate = await callApi(env, '/api/account/profile', {
      method: 'PUT',
      cookie: cookie1,
      body: {
        fullName: 'Aarav K. Sharma',
        city: 'Patna',
        pincode: '800001',
      },
    });
    assert.equal(profileUpdate.response.status, 200);
    assert.equal(profileUpdate.data.user.fullName, 'Aarav K. Sharma');
    assert.equal(profileUpdate.data.user.city, 'Patna');

    // 8. Logout clears session in D1
    const loggedOut = await callApi(env, '/api/auth/logout', {
      method: 'POST',
      cookie: cookie1,
    });
    assert.equal(loggedOut.response.status, 200);
    const meAfterLogout = await callApi(env, '/api/auth/me', { cookie: cookie1 });
    assert.equal(meAfterLogout.data.authenticated, false);

    // 9. Password login works via formatted mobile number (+91 98765 43210)
    const loginPhone = await callApi(env, '/api/auth/login/password', {
      method: 'POST',
      body: {
        identifier: '+91 98765 43210',
        password: 'StrongPassword123',
        turnstileToken: 'valid-turnstile-token',
      },
    });
    assert.equal(loginPhone.response.status, 200);
    assert.equal(loginPhone.data.user.email, 'aarav@example.com');

    // 10. Passwordless Email OTP login works
    const reqLoginOtp = await callApi(env, '/api/auth/login/request-otp', {
      method: 'POST',
      body: {
        email: 'aarav@example.com',
        turnstileToken: 'valid-turnstile-token',
      },
    });
    assert.equal(reqLoginOtp.response.status, 200);
    assert.equal(sentEmails.length, 2);

    const verifyLogin = await callApi(env, '/api/auth/login/verify-otp', {
      method: 'POST',
      body: {
        challengeId: reqLoginOtp.data.challengeId,
        otp: sentEmails[1].otp,
      },
    });
    assert.equal(verifyLogin.response.status, 200);
    const cookie2 = extractCookieValue(verifyLogin.setCookie);
    assert.ok(cookie2.startsWith('medicsys_session='));

    // 11. Password reset via Mailjet OTP updates password and revokes old sessions
    const reqReset = await callApi(env, '/api/auth/password-reset/request-otp', {
      method: 'POST',
      body: {
        email: 'aarav@example.com',
        turnstileToken: 'valid-turnstile-token',
      },
    });
    assert.equal(reqReset.response.status, 200);
    assert.equal(sentEmails.length, 3);

    const confirmReset = await callApi(env, '/api/auth/password-reset/confirm', {
      method: 'POST',
      body: {
        challengeId: reqReset.data.challengeId,
        otp: sentEmails[2].otp,
        newPassword: 'NewStrongPassword456',
      },
    });
    assert.equal(confirmReset.response.status, 200);

    // Old session revoked
    const oldSessionCheck = await callApi(env, '/api/auth/me', { cookie: cookie2 });
    assert.equal(oldSessionCheck.data.authenticated, false);

    // Old password rejected, new password succeeds
    const oldPwdLogin = await callApi(env, '/api/auth/login/password', {
      method: 'POST',
      body: {
        identifier: 'aarav@example.com',
        password: 'StrongPassword123',
        turnstileToken: 'valid-turnstile-token',
      },
    });
    assert.equal(oldPwdLogin.response.status, 401);

    const newPwdLogin = await callApi(env, '/api/auth/login/password', {
      method: 'POST',
      body: {
        identifier: 'aarav@example.com',
        password: 'NewStrongPassword456',
        turnstileToken: 'valid-turnstile-token',
      },
    });
    assert.equal(newPwdLogin.response.status, 200);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
