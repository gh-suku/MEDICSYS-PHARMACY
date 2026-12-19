import test from 'node:test';
import assert from 'node:assert/strict';

import {
  bytesToHex,
  digestWithOptionalSecret,
  generateNumericOtp,
  hashAdminSessionToken,
  hashOtp,
  hashPassword,
  hashSessionToken,
  hexToBytes,
  randomHex,
  randomToken,
  timingSafeEqualBytes,
  timingSafeEqualStrings,
  verifyPassword,
} from '../worker/lib/crypto.js';
import {
  isValidEmail,
  isValidOtpCode,
  maskEmail,
  normalizeEmail,
  normalizeFullName,
  normalizeOtpCode,
  normalizePhone,
  validatePassword,
} from '../worker/lib/validation.js';
import {
  adminErrorResponse,
  adminJsonResponse,
  applyAdminSecurityHeaders,
  buildAdminSessionCookie,
  buildSessionCookie,
  errorResponse,
  getClientIp,
  isSecureRequest,
  jsonResponse,
  parseCookies,
  parseJsonBody,
  verifySameOriginMutation,
} from '../worker/lib/http.js';
import {
  buildSupabaseHeaders,
  deleteImageFromSupabaseBucket,
  isMissingRelationError,
  resolveSupabaseConfig,
  serializeCategoryRow,
  serializeProductRow,
  SUPABASE_CATALOG_BUCKET,
  supabaseRestRequest,
  uploadImageToSupabaseBucket,
} from '../worker/lib/supabase.js';
import { sendOtpEmail } from '../worker/lib/mailjet.js';
import {
  computeRazorpaySignature,
  createCheckoutIntegrityToken,
  createRazorpayOrder,
  fetchRazorpayOrder,
  resolveRazorpayConfig,
  verifyCheckoutIntegrityToken,
  verifyRazorpayPaymentSignature,
} from '../worker/lib/razorpay.js';
import { verifyTurnstileToken } from '../worker/lib/turnstile.js';

function makeJwt(payloadObj) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  return `${header}.${payload}.mocksignature12345`;
}

// ============================================================================
// Crypto Utilities Tests
// ============================================================================

test('Crypto: bytesToHex and hexToBytes handle round-trips and malformed inputs', () => {
  const sample = new Uint8Array([0, 1, 15, 16, 127, 255]);
  const hex = bytesToHex(sample);
  assert.equal(hex, '00010f107fff');
  assert.deepEqual(hexToBytes(hex), sample);
  assert.deepEqual(hexToBytes('00010F107FFF'), sample);

  assert.equal(hexToBytes('abc'), null); // odd length
  assert.equal(hexToBytes('zz11'), null); // invalid hex
  assert.equal(hexToBytes(''), null);
  assert.equal(hexToBytes(null), null);
  assert.equal(hexToBytes(1234), null);
});

test('Crypto: randomHex, randomToken, and generateNumericOtp produce valid cryptographic outputs', () => {
  const hexA = randomHex(16);
  const hexB = randomHex(16);
  assert.match(hexA, /^[0-9a-f]{32}$/);
  assert.notEqual(hexA, hexB);

  const tokA = randomToken(32);
  const tokB = randomToken(32);
  assert.match(tokA, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(tokA.includes('='), false);
  assert.equal(tokA.includes('+'), false);
  assert.equal(tokA.includes('/'), false);
  assert.notEqual(tokA, tokB);

  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const otp = generateNumericOtp(6);
    assert.match(otp, /^\d{6}$/);
    seen.add(otp);
  }
  assert.ok(seen.size > 150, 'OTP generator should produce high variety across 200 samples');
});

test('Crypto: timingSafeEqualBytes and timingSafeEqualStrings reject mismatches safely', () => {
  assert.equal(timingSafeEqualBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 3])), true);
  assert.equal(timingSafeEqualBytes(new Uint8Array([1, 2, 3]), new Uint8Array([1, 2, 4])), false);
  assert.equal(timingSafeEqualBytes(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3])), false);
  assert.equal(timingSafeEqualBytes('abc', 'abc'), false);

  assert.equal(timingSafeEqualStrings('hmac:abcd', 'hmac:abcd'), true);
  assert.equal(timingSafeEqualStrings('hmac:abcd', 'hmac:abce'), false);
  assert.equal(timingSafeEqualStrings('short', 'longer'), false);
  assert.equal(timingSafeEqualStrings(null, 'null'), false);
});

test('Crypto: PBKDF2 password hashing and verification checks iterations, salt, and tampering', async () => {
  const hash1 = await hashPassword('MedicsysPass!2026');
  const hash2 = await hashPassword('MedicsysPass!2026');

  assert.match(hash1, /^pbkdf2_sha256\$100000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.notEqual(hash1, hash2); // unique random salt every time

  assert.equal(await verifyPassword('MedicsysPass!2026', hash1), true);
  assert.equal(await verifyPassword('WrongPassword!2026', hash1), false);
  assert.equal(await verifyPassword('', hash1), false);
  assert.equal(await verifyPassword(null, hash1), false);

  // Tampered digest
  const parts = hash1.split('$');
  const tamperedDigest = `${parts[0]}$${parts[1]}$${parts[2]}$${'0'.repeat(64)}`;
  assert.equal(await verifyPassword('MedicsysPass!2026', tamperedDigest), false);

  // Invalid format or iteration bounds
  assert.equal(await verifyPassword('MedicsysPass!2026', 'bcrypt$10$abc$def'), false);
  assert.equal(await verifyPassword('MedicsysPass!2026', `pbkdf2_sha256$0$${parts[2]}$${parts[3]}`), false);
  assert.equal(await verifyPassword('MedicsysPass!2026', `pbkdf2_sha256$200000$${parts[2]}$${parts[3]}`), false);
  assert.equal(await verifyPassword('MedicsysPass!2026', 'pbkdf2_sha256$100000$badhex$badhex'), false);
});

test('Crypto: HMAC domain separation across OTP, user sessions, and admin sessions', async () => {
  const withSecret = await digestWithOptionalSecret('payload', 'test-hmac-secret');
  const withoutSecret = await digestWithOptionalSecret('payload', '');
  assert.ok(withSecret.startsWith('hmac:'));
  assert.ok(withoutSecret.startsWith('sha256:'));
  assert.notEqual(withSecret, withoutSecret);

  const env = { AUTH_SESSION_SECRET: 'super-unit-secret' };
  const userTokHash = await hashSessionToken('same-raw-token', env);
  const adminTokHash = await hashAdminSessionToken('same-raw-token', env);
  assert.notEqual(userTokHash, adminTokHash);

  const otpA = await hashOtp({
    challengeId: 'c1',
    purpose: 'signup',
    email: 'a@example.com',
    otpSalt: 'salt1',
    otpCode: '123456',
    env,
  });
  const otpB = await hashOtp({
    challengeId: 'c1',
    purpose: 'login',
    email: 'a@example.com',
    otpSalt: 'salt1',
    otpCode: '123456',
    env,
  });
  assert.notEqual(otpA, otpB);
});

// ============================================================================
// Validation Utilities Tests
// ============================================================================

test('Validation: normalizeFullName, normalizeEmail, isValidEmail, maskEmail', () => {
  assert.equal(normalizeFullName('   Raju    Kumar  \t '), 'Raju Kumar');
  assert.equal(normalizeFullName(123), '');

  assert.equal(normalizeEmail('  Patient@MedicsysPharmacy.IN '), 'patient@medicsyspharmacy.in');
  assert.equal(normalizeEmail(undefined), '');

  assert.equal(isValidEmail('patient@medicsyspharmacy.in'), true);
  assert.equal(isValidEmail('a@b.co'), true);
  assert.equal(isValidEmail('missing-at.com'), false);
  assert.equal(isValidEmail('user@localhost'), false);
  assert.equal(isValidEmail('bad email@example.com'), false);
  assert.equal(isValidEmail(`${'a'.repeat(250)}@example.com`), false);

  assert.equal(maskEmail('raju@medicsyspharmacy.in'), 'ra***u@medicsyspharmacy.in');
  assert.equal(maskEmail('ab@example.com'), 'a***@example.com');
  assert.equal(maskEmail('a@example.com'), 'a***@example.com');
  assert.equal(maskEmail('invalid'), 'invalid');
});

test('Validation: normalizePhone handles Indian and international formats cleanly', () => {
  assert.equal(normalizePhone('9876543210'), '+919876543210');
  assert.equal(normalizePhone('09876543210'), '+919876543210');
  assert.equal(normalizePhone('919876543210'), '+919876543210');
  assert.equal(normalizePhone('+91 98765-43210'), '+919876543210');
  assert.equal(normalizePhone('(987) 654-3210'), '+919876543210');
  assert.equal(normalizePhone('+1 415 555 2671'), '+14155552671');

  assert.equal(normalizePhone('12345'), '');
  assert.equal(normalizePhone('abcde12345'), '');
  assert.equal(normalizePhone('   '), '');
  assert.equal(normalizePhone(null), '');
});

test('Validation: validatePassword and OTP validators enforce constraints', () => {
  assert.match(validatePassword(null), /required/i);
  assert.match(validatePassword('1234567'), /at least 8/i);
  assert.match(validatePassword('x'.repeat(129)), /128 characters or fewer/i);
  assert.equal(validatePassword('ValidPass!8'), '');
  assert.equal(validatePassword('x'.repeat(128)), '');

  assert.equal(normalizeOtpCode('  482910 '), '482910');
  assert.equal(normalizeOtpCode(482910), '');
  assert.equal(isValidOtpCode('000421'), true);
  assert.equal(isValidOtpCode('12345'), false);
  assert.equal(isValidOtpCode('1234567'), false);
  assert.equal(isValidOtpCode('12345a'), false);
});

// ============================================================================
// HTTP & Cookie Utilities Tests
// ============================================================================

test('HTTP: response helpers set strict security and no-store headers', async () => {
  const res = jsonResponse({ ok: true, x: 1 }, 201, { 'X-Custom': 'yes' });
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Content-Type'), 'application/json; charset=utf-8');
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.equal(res.headers.get('X-Custom'), 'yes');
  assert.deepEqual(await res.json(), { ok: true, x: 1 });

  const errRes = errorResponse('Bad input', 422, { field: 'email' });
  assert.equal(errRes.status, 422);
  assert.deepEqual(await errRes.json(), { ok: false, error: 'Bad input', field: 'email' });

  const adminRes = adminJsonResponse({ ok: true }, 200);
  assert.equal(adminRes.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
  assert.equal(adminRes.headers.get('X-Frame-Options'), 'DENY');
  assert.equal(adminRes.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(adminRes.headers.get('Referrer-Policy'), 'no-referrer');
  assert.match(adminRes.headers.get('Cache-Control'), /no-store/);

  const adminErr = adminErrorResponse('Forbidden', 403);
  assert.equal(adminErr.status, 403);
  assert.equal(adminErr.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');

  const h = new Headers();
  applyAdminSecurityHeaders(h);
  assert.equal(h.get('Pragma'), 'no-cache');
});

test('HTTP: parseJsonBody validates object payloads, malformed JSON, and byte limits', async () => {
  const validReq = new Request('https://medicsyspharmacy.in/api/test', {
    method: 'POST',
    body: JSON.stringify({ hello: 'world' }),
  });
  assert.deepEqual(await parseJsonBody(validReq), { ok: true, data: { hello: 'world' } });

  const emptyReq = new Request('https://medicsyspharmacy.in/api/test', { method: 'POST' });
  assert.deepEqual(await parseJsonBody(emptyReq), { ok: true, data: {} });

  const arrayReq = new Request('https://medicsyspharmacy.in/api/test', {
    method: 'POST',
    body: JSON.stringify([1, 2, 3]),
  });
  assert.equal((await parseJsonBody(arrayReq)).status, 400);

  const badJsonReq = new Request('https://medicsyspharmacy.in/api/test', {
    method: 'POST',
    body: '{bad json',
  });
  assert.equal((await parseJsonBody(badJsonReq)).status, 400);

  const hugeBodyReq = new Request('https://medicsyspharmacy.in/api/test', {
    method: 'POST',
    body: JSON.stringify({ pad: 'a'.repeat(500) }),
  });
  assert.equal((await parseJsonBody(hugeBodyReq, 100)).status, 413);

  const spoofedHeaderReq = new Request('https://medicsyspharmacy.in/api/test', {
    method: 'POST',
    headers: { 'Content-Length': '999999' },
    body: '{}',
  });
  assert.equal((await parseJsonBody(spoofedHeaderReq, 100)).status, 413);
});

test('HTTP: IP extraction, HTTPS detection, cookie parsing, and cookie builders', () => {
  const req1 = new Request('https://medicsyspharmacy.in/test', {
    headers: {
      'CF-Connecting-IP': ' 203.0.113.10 ',
      'X-Forwarded-For': '198.51.100.1, 10.0.0.1',
      Cookie: 'a=hello%20world; b=val=with=eq; broken=%E0%A4%A',
    },
  });
  assert.equal(getClientIp(req1), '203.0.113.10');
  assert.equal(isSecureRequest(req1), true);
  assert.deepEqual(parseCookies(req1), {
    a: 'hello world',
    b: 'val=with=eq',
    broken: '%E0%A4%A',
  });

  const reqHttpForwarded = new Request('http://localhost:5173/test', {
    headers: { 'x-forwarded-proto': 'https', 'X-Forwarded-For': '198.51.100.7, 10.0.0.2' },
  });
  assert.equal(getClientIp(reqHttpForwarded), '198.51.100.7');
  assert.equal(isSecureRequest(reqHttpForwarded), true);

  const reqPlainHttp = new Request('http://localhost:5173/test');
  assert.equal(getClientIp(reqPlainHttp), '');
  assert.equal(isSecureRequest(reqPlainHttp), false);

  const userCookieLong = buildSessionCookie('tok+1', { request: req1, rememberMe: true });
  assert.match(userCookieLong, /medicsys_session=tok%2B1/);
  assert.match(userCookieLong, /HttpOnly/);
  assert.match(userCookieLong, /SameSite=Lax/);
  assert.match(userCookieLong, /Max-Age=2592000/);
  assert.match(userCookieLong, /Secure/);

  const userCookieSession = buildSessionCookie('tok', { request: reqPlainHttp, rememberMe: false });
  assert.equal(userCookieSession.includes('Max-Age='), false);
  assert.equal(userCookieSession.includes('Secure'), false);

  const userCookieClear = buildSessionCookie('', { request: req1, clear: true });
  assert.match(userCookieClear, /Max-Age=0/);

  const adminCookie = buildAdminSessionCookie('admintok', { request: req1 });
  assert.match(adminCookie, /medicsys_admin_session=admintok/);
  assert.match(adminCookie, /SameSite=Strict/);
  assert.match(adminCookie, /HttpOnly/);
  assert.match(adminCookie, /Max-Age=43200/);
  assert.match(adminCookie, /Secure/);
});

test('HTTP: verifySameOriginMutation blocks cross-origin and malformed origin/referer headers', () => {
  const okSame = new Request('https://medicsyspharmacy.in/api/admin/login', {
    method: 'POST',
    headers: { Origin: 'https://medicsyspharmacy.in', 'Sec-Fetch-Site': 'same-origin' },
  });
  assert.equal(verifySameOriginMutation(okSame).ok, true);

  const okNone = new Request('https://medicsyspharmacy.in/api/admin/login', {
    method: 'POST',
    headers: { 'Sec-Fetch-Site': 'none' },
  });
  assert.equal(verifySameOriginMutation(okNone).ok, true);

  const badSecFetch = new Request('https://medicsyspharmacy.in/api/admin/login', {
    method: 'POST',
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(verifySameOriginMutation(badSecFetch).ok, false);

  const badOrigin = new Request('https://medicsyspharmacy.in/api/admin/login', {
    method: 'POST',
    headers: { Origin: 'https://attacker.example' },
  });
  assert.equal(verifySameOriginMutation(badOrigin).ok, false);

  const malformedOrigin = new Request('https://medicsyspharmacy.in/api/admin/login', {
    method: 'POST',
    headers: { Origin: 'not-a-url' },
  });
  assert.equal(verifySameOriginMutation(malformedOrigin).ok, false);

  const badReferer = new Request('https://medicsyspharmacy.in/api/admin/login', {
    method: 'POST',
    headers: { Referer: 'https://attacker.example/phish.html' },
  });
  assert.equal(verifySameOriginMutation(badReferer).ok, false);

  const malformedReferer = new Request('https://medicsyspharmacy.in/api/admin/login', {
    method: 'POST',
    headers: { Referer: '::invalid::' },
  });
  assert.equal(verifySameOriginMutation(malformedReferer).ok, false);
});

// ============================================================================
// Supabase Helper Tests
// ============================================================================

test('Supabase: resolveSupabaseConfig and buildSupabaseHeaders distinguish opaque vs JWT keys', () => {
  const opaqueCfg = resolveSupabaseConfig({
    supabase_url: 'https://demo-project.supabase.co/',
    supabase_api: 'sb_publishable_demo_key',
    SUPABASE_SECRET_KEY: 'sb_secret_demo_key',
  });
  assert.equal(opaqueCfg.url, 'https://demo-project.supabase.co');
  assert.equal(opaqueCfg.hasReadAccess, true);
  assert.equal(opaqueCfg.hasWriteAccess, true);
  assert.equal(opaqueCfg.readKey, 'sb_secret_demo_key');

  const publishableOnlyCfg = resolveSupabaseConfig({
    SUPABASE_URL: 'https://demo-project.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_demo_key',
  });
  assert.equal(publishableOnlyCfg.hasReadAccess, true);
  assert.equal(publishableOnlyCfg.hasWriteAccess, false);
  assert.equal(publishableOnlyCfg.secretKey, '');

  const legacyServiceJwt = makeJwt({ role: 'service_role' });
  const legacyServiceCfg = resolveSupabaseConfig({
    supabase_url: 'https://demo-project.supabase.co',
    supabase_api: legacyServiceJwt,
  });
  assert.equal(legacyServiceCfg.hasWriteAccess, true);
  assert.equal(legacyServiceCfg.secretKey, legacyServiceJwt);

  const legacyAnonJwt = makeJwt({ role: 'anon' });
  const legacyAnonCfg = resolveSupabaseConfig({
    supabase_url: 'https://demo-project.supabase.co',
    supabase_api: legacyAnonJwt,
  });
  assert.equal(legacyAnonCfg.hasReadAccess, true);
  assert.equal(legacyAnonCfg.hasWriteAccess, false);
  assert.equal(legacyAnonCfg.invalidSecretKey, false);

  const misconfiguredSecretCfg = resolveSupabaseConfig({
    SUPABASE_URL: 'https://demo-project.supabase.co',
    SUPABASE_SECRET_KEY: 'sb_publishable_wrong_key_here',
  });
  assert.equal(misconfiguredSecretCfg.hasReadAccess, true);
  assert.equal(misconfiguredSecretCfg.hasWriteAccess, false);
  assert.equal(misconfiguredSecretCfg.invalidSecretKey, true);
  assert.equal(misconfiguredSecretCfg.secretKey, '');

  // Header construction
  const opaqueHeaders = buildSupabaseHeaders('sb_secret_demo_key');
  assert.equal(opaqueHeaders.apikey, 'sb_secret_demo_key');
  assert.equal('Authorization' in opaqueHeaders, false);

  const jwtHeaders = buildSupabaseHeaders(legacyServiceJwt);
  assert.equal(jwtHeaders.apikey, legacyServiceJwt);
  assert.equal(jwtHeaders.Authorization, `Bearer ${legacyServiceJwt}`);

  assert.equal(isMissingRelationError({ code: '42P01' }), true);
  assert.equal(isMissingRelationError({ code: 'PGRST205' }), true);
  assert.equal(isMissingRelationError({ message: 'Could not find the table public.orders' }), true);
  assert.equal(isMissingRelationError({ code: '23505', message: 'duplicate key' }), false);
});

test('Supabase: uploadImageToSupabaseBucket validates file type, empty files, 5MB limit, and success', async () => {
  await assert.rejects(
    () =>
      uploadImageToSupabaseBucket({
        url: 'https://demo-project.supabase.co',
        secretKey: 'sb_secret_demo',
        file: null,
      }),
    (err) => err.status === 400
  );

  await assert.rejects(
    () =>
      uploadImageToSupabaseBucket({
        url: 'https://demo-project.supabase.co',
        secretKey: 'sb_secret_demo',
        file: new File([], 'empty.png', { type: 'image/png' }),
      }),
    (err) => err.status === 400
  );

  await assert.rejects(
    () =>
      uploadImageToSupabaseBucket({
        url: 'https://demo-project.supabase.co',
        secretKey: 'sb_secret_demo',
        file: new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' }),
      }),
    (err) => err.status === 413
  );

  await assert.rejects(
    () =>
      uploadImageToSupabaseBucket({
        url: 'https://demo-project.supabase.co',
        secretKey: 'sb_secret_demo',
        file: new File([new Uint8Array([1, 2, 3])], 'doc.pdf', { type: 'application/pdf' }),
      }),
    (err) => err.status === 400
  );

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.ok(String(url).includes(`/storage/v1/object/${SUPABASE_CATALOG_BUCKET}/categories/`));
    assert.equal(init.headers['Content-Type'], 'image/webp');
    return new Response(JSON.stringify({ Key: 'ok' }), { status: 200 });
  };
  try {
    const uploaded = await uploadImageToSupabaseBucket({
      url: 'https://demo-project.supabase.co',
      secretKey: 'sb_secret_demo',
      folder: 'categories',
      slugHint: 'Ayurvedic & Care!',
      file: new File(
        [new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])],
        'ayurvedic.webp',
        { type: 'image/webp' }
      ),
    });
    assert.match(uploaded.objectPath, /^categories\/[0-9a-f-]+-ayurvedic-care\.webp$/);
    assert.ok(uploaded.publicUrl.startsWith('https://demo-project.supabase.co/storage/v1/object/public/medicsys-catalog/categories/'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Supabase: REST error wrapping, best-effort bucket delete, and row serializers', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('network-fail')) {
      throw new Error('ECONNRESET');
    }
    if (String(url).includes('conflict')) {
      return new Response(JSON.stringify({ code: '23505', message: 'duplicate key value' }), { status: 409 });
    }
    return new Response('', { status: 204 });
  };

  try {
    await assert.rejects(
      () => supabaseRestRequest({ url: 'https://demo-project.supabase.co', apiKey: 'sb_secret_x', path: 'network-fail' }),
      (err) => err.status === 502
    );
    await assert.rejects(
      () => supabaseRestRequest({ url: 'https://demo-project.supabase.co', apiKey: 'sb_secret_x', path: 'conflict' }),
      (err) => err.status === 409 && err.code === '23505'
    );

    // Best-effort cleanup never throws on network error
    await deleteImageFromSupabaseBucket({
      url: 'https://demo-project.supabase.co',
      secretKey: 'sb_secret_x',
      objectPath: 'network-fail',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  const cat = serializeCategoryRow({ id: 'c1', name: 'Syrups', slug: 'syrups' });
  assert.equal(cat.badge, 'Essential Care');
  assert.equal(cat.imageUrl, '/images/products/tablets-capsules.svg');
  assert.equal(cat.displayOrder, 10);
  assert.equal(cat.isActive, true);

  const prod = serializeProductRow(
    { id: 'p1', category_id: 'c1', name: 'Cough Syrup', slug: 'cough-syrup', sku: 'SKU1', price: '98.5' },
    new Map([['c1', cat]])
  );
  assert.equal(prod.categorySlug, 'syrups');
  assert.equal(prod.categoryName, 'Syrups');
  assert.equal(prod.price, 98.5);
  assert.equal(prod.mrp, 98.5);
  assert.equal(prod.imageUrl, '/images/products/tablets-capsules.svg');
});

// ============================================================================
// Turnstile & Mailjet Unit Tests
// ============================================================================

test('Turnstile: handles missing secret, empty token, action mismatch, network errors, and localhost dev proxy', async () => {
  const noSecret = await verifyTurnstileToken({ token: 't', env: {} });
  assert.equal(noSecret.ok, false);
  assert.equal(noSecret.status, 503);

  const noToken = await verifyTurnstileToken({ token: '   ', env: { TURNSTILE_SECRET_KEY: 'sec' } });
  assert.equal(noToken.ok, false);
  assert.equal(noToken.status, 400);

  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedPayload = null;
  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    if (capturedUrl.includes('network-down')) throw new Error('ETIMEDOUT');
    capturedPayload = JSON.parse(init.body);
    if (capturedPayload.response === 'action-mismatch') {
      return new Response(JSON.stringify({ success: true, action: 'wrong_action', hostname: 'localhost' }), { status: 200 });
    }
    if (capturedPayload.response === 'expired-tok') {
      return new Response(JSON.stringify({ success: false, 'error-codes': ['timeout-or-duplicate'] }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true, action: 'login_password', hostname: 'localhost' }), { status: 200 });
  };

  try {
    const localReq = new Request('http://localhost:5173/api/auth/login/password', {
      headers: { 'CF-Connecting-IP': '1.2.3.4' },
    });
    const proxyRes = await verifyTurnstileToken({
      token: 'good-tok',
      request: localReq,
      env: { TURNSTILE_SECRET_KEY: 'sec', DEV_TURNSTILE_VERIFY_URL: 'http://127.0.0.1:54321/siteverify' },
      expectedAction: 'login_password',
    });
    assert.equal(proxyRes.ok, true);
    assert.equal(capturedUrl, 'http://127.0.0.1:54321/siteverify');
    assert.equal(capturedPayload.remoteip, '1.2.3.4');

    // Non-localhost request must NOT use dev proxy (SSRF prevention)
    const prodReq = new Request('https://medicsyspharmacy.in/api/auth/login/password');
    await verifyTurnstileToken({
      token: 'good-tok',
      request: prodReq,
      env: { TURNSTILE_SECRET_KEY: 'sec', DEV_TURNSTILE_VERIFY_URL: 'http://127.0.0.1:54321/siteverify' },
      expectedAction: 'login_password',
    });
    assert.equal(capturedUrl, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');

    const mismatchRes = await verifyTurnstileToken({
      token: 'action-mismatch',
      request: prodReq,
      env: { TURNSTILE_SECRET_KEY: 'sec' },
      expectedAction: 'login_password',
    });
    assert.equal(mismatchRes.ok, false);
    assert.match(mismatchRes.error, /action mismatch/i);

    const expiredRes = await verifyTurnstileToken({
      token: 'expired-tok',
      request: prodReq,
      env: { TURNSTILE_SECRET_KEY: 'sec' },
    });
    assert.equal(expiredRes.ok, false);
    assert.match(expiredRes.error, /expired/i);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Mailjet: escapes HTML in recipient name, sets Basic auth header, and handles missing credentials / errors', async () => {
  const noCreds = await sendOtpEmail({ toEmail: 'u@example.com', otpCode: '123456', purpose: 'signup', env: {} });
  assert.equal(noCreds.ok, false);
  assert.equal(noCreds.status, 503);

  const noFrom = await sendOtpEmail({
    toEmail: 'u@example.com',
    otpCode: '123456',
    purpose: 'signup',
    env: { MAILJET_API_KEY: 'k', MAILJET_SECRET_KEY: 's' },
  });
  assert.equal(noFrom.ok, false);
  assert.equal(noFrom.status, 503);

  const originalFetch = globalThis.fetch;
  let capturedBody = null;
  let capturedAuth = '';
  globalThis.fetch = async (_url, init) => {
    capturedAuth = init.headers.Authorization;
    capturedBody = JSON.parse(init.body);
    if (capturedBody.Messages[0].To[0].Email === 'fail@example.com') {
      return new Response(JSON.stringify({ ErrorMessage: 'Sender rejected' }), { status: 400 });
    }
    return new Response(
      JSON.stringify({ Messages: [{ Status: 'success', To: [{ MessageID: 999 }] }] }),
      { status: 200 }
    );
  };

  try {
    const okRes = await sendOtpEmail({
      toEmail: 'patient@example.com',
      toName: '<script>alert(1)</script>',
      otpCode: '654321',
      purpose: 'reset_password',
      expiresMinutes: 10,
      env: {
        MAILJET_API_KEY: 'mjkey',
        MAILJET_SECRET_KEY: 'mjsec',
        MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
        MAILJET_FROM_NAME: 'Medicsys',
      },
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.messageId, 999);
    assert.equal(capturedAuth, `Basic ${Buffer.from('mjkey:mjsec').toString('base64')}`);
    assert.match(capturedBody.Messages[0].Subject, /Reset your Medicsys Pharmacy password/);
    assert.equal(capturedBody.Messages[0].HTMLPart.includes('<script>'), false);
    assert.ok(capturedBody.Messages[0].HTMLPart.includes('&lt;script&gt;'));

    const failRes = await sendOtpEmail({
      toEmail: 'fail@example.com',
      toName: 'User',
      otpCode: '111111',
      purpose: 'login',
      env: {
        MAILJET_API_KEY: 'mjkey',
        MAILJET_SECRET_KEY: 'mjsec',
        MAILJET_FROM_EMAIL: 'no-reply@medicsyspharmacy.in',
      },
    });
    assert.equal(failRes.ok, false);
    assert.equal(failRes.status, 502);
    assert.match(failRes.error, /Sender rejected/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Razorpay: config precedence, HMAC signature verification, integrity tokens, and REST client', async () => {
  const unconfigured = resolveRazorpayConfig({});
  assert.equal(unconfigured.configured, false);
  assert.equal(unconfigured.mode, 'unconfigured');

  const testCfg = resolveRazorpayConfig({
    razorpay_test_api: 'rzp_test_unit_key',
    razorpay_test_secret: 'unit_test_secret',
  });
  assert.equal(testCfg.configured, true);
  assert.equal(testCfg.mode, 'test');
  assert.equal(testCfg.isTestMode, true);
  assert.equal(testCfg.keyId, 'rzp_test_unit_key');

  const livePriorityCfg = resolveRazorpayConfig({
    RAZORPAY_KEY_ID: 'rzp_live_unit_key',
    RAZORPAY_KEY_SECRET: 'unit_live_secret',
    razorpay_test_api: 'rzp_test_unit_key',
    razorpay_test_secret: 'unit_test_secret',
  });
  assert.equal(livePriorityCfg.mode, 'live');
  assert.equal(livePriorityCfg.isTestMode, false);
  assert.equal(livePriorityCfg.keyId, 'rzp_live_unit_key');

  const sig = await computeRazorpaySignature({
    orderId: 'order_ABC123',
    paymentId: 'pay_XYZ789',
    keySecret: 'unit_test_secret',
  });
  assert.match(sig, /^[0-9a-f]{64}$/);
  assert.equal(
    await verifyRazorpayPaymentSignature({
      orderId: 'order_ABC123',
      paymentId: 'pay_XYZ789',
      signature: sig.toUpperCase(),
      keySecret: 'unit_test_secret',
    }),
    true
  );
  assert.equal(
    await verifyRazorpayPaymentSignature({
      orderId: 'order_ABC123',
      paymentId: 'pay_TAMPERED',
      signature: sig,
      keySecret: 'unit_test_secret',
    }),
    false
  );
  assert.equal(
    await verifyRazorpayPaymentSignature({
      orderId: 'order_ABC123',
      paymentId: 'pay_XYZ789',
      signature: 'not-hex',
      keySecret: 'unit_test_secret',
    }),
    false
  );

  const token = await createCheckoutIntegrityToken({
    razorpayOrderId: 'order_ABC123',
    amountPaise: 37000,
    orderNumber: 'MED-20261209-ABCDEF',
    secret: 'unit-hmac-secret',
  });
  const okTok = await verifyCheckoutIntegrityToken({
    token,
    razorpayOrderId: 'order_ABC123',
    amountPaise: 37000,
    secret: 'unit-hmac-secret',
  });
  assert.deepEqual(okTok, { ok: true, orderNumber: 'MED-20261209-ABCDEF' });

  const tamperedAmountTok = await verifyCheckoutIntegrityToken({
    token,
    razorpayOrderId: 'order_ABC123',
    amountPaise: 10000,
    secret: 'unit-hmac-secret',
  });
  assert.equal(tamperedAmountTok.ok, false);

  const expiredTok = await createCheckoutIntegrityToken({
    razorpayOrderId: 'order_ABC123',
    amountPaise: 37000,
    orderNumber: 'MED-20261209-ABCDEF',
    secret: 'unit-hmac-secret',
    ttlMs: -1000,
  });
  assert.equal(
    (
      await verifyCheckoutIntegrityToken({
        token: expiredTok,
        razorpayOrderId: 'order_ABC123',
        amountPaise: 37000,
        secret: 'unit-hmac-secret',
      })
    ).ok,
    false
  );

  await assert.rejects(
    () =>
      createRazorpayOrder({
        keyId: 'rzp_test_unit_key',
        keySecret: 'unit_test_secret',
        amountPaise: 50,
        receipt: 'MED-1',
      }),
    /Minimum online payment/
  );

  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedAuth = '';
  globalThis.fetch = async (url, init = {}) => {
    capturedUrl = String(url);
    capturedAuth = init.headers?.Authorization || '';
    if (capturedUrl.endsWith('/v1/orders') && init.method === 'POST') {
      const body = JSON.parse(init.body);
      return new Response(
        JSON.stringify({ id: 'order_MockCreated1', amount: body.amount, currency: body.currency, receipt: body.receipt }),
        { status: 200 }
      );
    }
    if (capturedUrl.endsWith('/v1/orders/order_MockCreated1')) {
      return new Response(
        JSON.stringify({ id: 'order_MockCreated1', amount: 37000, currency: 'INR', receipt: 'MED-1' }),
        { status: 200 }
      );
    }
    throw new Error(`Unexpected fetch: ${capturedUrl}`);
  };

  try {
    const localReq = new Request('http://localhost:5173/api/payments/razorpay/order');
    const created = await createRazorpayOrder({
      keyId: 'rzp_test_unit_key',
      keySecret: 'unit_test_secret',
      amountPaise: 37000,
      receipt: 'MED-1',
      notes: { store: 'Medicsys' },
      request: localReq,
      env: { DEV_RAZORPAY_API_BASE: 'http://127.0.0.1:54321/razorpay' },
    });
    assert.equal(created.id, 'order_MockCreated1');
    assert.equal(capturedUrl, 'http://127.0.0.1:54321/razorpay/v1/orders');
    assert.equal(capturedAuth, `Basic ${Buffer.from('rzp_test_unit_key:unit_test_secret').toString('base64')}`);

    // Non-localhost request must NOT use dev proxy (SSRF protection)
    const prodReq = new Request('https://medicsyspharmacy.in/api/orders');
    const fetched = await fetchRazorpayOrder({
      keyId: 'rzp_test_unit_key',
      keySecret: 'unit_test_secret',
      razorpayOrderId: 'order_MockCreated1',
      request: prodReq,
      env: { DEV_RAZORPAY_API_BASE: 'http://127.0.0.1:54321/razorpay' },
    });
    assert.equal(fetched.amount, 37000);
    assert.equal(capturedUrl, 'https://api.razorpay.com/v1/orders/order_MockCreated1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});
