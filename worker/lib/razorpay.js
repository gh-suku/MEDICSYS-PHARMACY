/**
 * Zero-dependency Razorpay Orders REST API & Web Crypto HMAC-SHA256 verification
 * for Cloudflare Workers.
 */

import { bytesToHex, timingSafeEqualStrings } from './crypto.js';

const RAZORPAY_API_BASE = 'https://api.razorpay.com';
const CHECKOUT_TOKEN_TTL_MS = 45 * 60 * 1000; // 45 minutes
const textEncoder = new TextEncoder();

function cleanRazorpayCredential(value) {
  const trimmed = String(value ?? '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Resolve Razorpay Key ID, Key Secret, and mode (`test` | `live` | `custom` | `unconfigured`).
 * Resolves credentials as matching pairs so standard/live vars (`RAZORPAY_KEY_ID` +
 * `RAZORPAY_KEY_SECRET`) are never mixed with legacy local test vars (`razorpay_test_api` +
 * `razorpay_test_secret`).
 */
export function resolveRazorpayConfig(env) {
  const primaryKeyId = cleanRazorpayCredential(
    env?.RAZORPAY_KEY_ID || env?.RAZORPAY_API_KEY || env?.VITE_RAZORPAY_KEY_ID || ''
  );
  const primaryKeySecret = cleanRazorpayCredential(
    env?.RAZORPAY_KEY_SECRET || env?.RAZORPAY_SECRET_KEY || ''
  );
  const testKeyId = cleanRazorpayCredential(env?.razorpay_test_api || '');
  const testKeySecret = cleanRazorpayCredential(env?.razorpay_test_secret || '');

  const hasPrimaryAny = Boolean(primaryKeyId || primaryKeySecret);
  const hasPrimaryPair = Boolean(primaryKeyId && primaryKeySecret);
  const hasTestAny = Boolean(testKeyId || testKeySecret);
  const hasTestPair = Boolean(testKeyId && testKeySecret);

  let keyId = '';
  let keySecret = '';
  let hasPartialConfig = false;

  if (hasPrimaryPair) {
    keyId = primaryKeyId;
    keySecret = primaryKeySecret;
  } else if (hasPrimaryAny) {
    hasPartialConfig = true;
  } else if (hasTestPair) {
    keyId = testKeyId;
    keySecret = testKeySecret;
  } else if (hasTestAny) {
    hasPartialConfig = true;
  }

  const configured = Boolean(keyId && keySecret);
  let mode = 'unconfigured';
  if (configured) {
    if (keyId.startsWith('rzp_live_')) {
      mode = 'live';
    } else if (keyId.startsWith('rzp_test_')) {
      mode = 'test';
    } else {
      mode = 'custom';
    }
  }

  return {
    keyId,
    keySecret,
    configured,
    mode,
    isTestMode: mode === 'test',
    hasPartialConfig,
  };
}

/**
 * Build a user-safe message when Razorpay credentials are missing or partially configured.
 */
export function getRazorpayUnconfiguredMessage(rzp, offlineOptionLabel = 'Offline Payment') {
  if (rzp?.hasPartialConfig) {
    return `Online Razorpay payment credentials are incomplete on the server (Key ID and Key Secret must both be set as a matching pair). Please choose ${offlineOptionLabel} or try again later.`;
  }
  return `Online Razorpay payments are not configured on the server yet. Please choose ${offlineOptionLabel} or try again later.`;
}

function resolveRazorpayApiBase(request, env) {
  const devBase = String(env?.DEV_RAZORPAY_API_BASE || '').trim().replace(/\/+$/, '');
  if (!devBase || !request) {
    return RAZORPAY_API_BASE;
  }

  try {
    const reqHost = new URL(request.url).hostname;
    const proxyUrl = new URL(devBase);
    if (
      (reqHost === 'localhost' || reqHost === '127.0.0.1') &&
      proxyUrl.protocol === 'http:' &&
      proxyUrl.hostname === '127.0.0.1'
    ) {
      return devBase;
    }
  } catch {
    // Fall back to direct Razorpay endpoint if URL parsing fails
  }

  return RAZORPAY_API_BASE;
}

export function buildRazorpayAuthHeader(keyId, keySecret) {
  return `Basic ${btoa(`${keyId}:${keySecret}`)}`;
}

async function hmacSha256Hex(payload, secret) {
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payload));
  return bytesToHex(new Uint8Array(sig));
}

/**
 * Compute Razorpay's expected HMAC-SHA256 payment signature for `order_id|payment_id`.
 */
export async function computeRazorpaySignature({ orderId, paymentId, keySecret }) {
  return hmacSha256Hex(`${orderId}|${paymentId}`, keySecret);
}

/**
 * Verify `razorpay_signature` in constant time against `order_id|payment_id`.
 */
export async function verifyRazorpayPaymentSignature({
  orderId,
  paymentId,
  signature,
  keySecret,
}) {
  if (
    typeof orderId !== 'string' ||
    typeof paymentId !== 'string' ||
    typeof signature !== 'string' ||
    typeof keySecret !== 'string'
  ) {
    return false;
  }

  const cleanOrderId = orderId.trim();
  const cleanPaymentId = paymentId.trim();
  const cleanSignature = signature.trim().toLowerCase();
  const cleanSecret = keySecret.trim();

  if (!cleanOrderId || !cleanPaymentId || !cleanSecret || !/^[0-9a-f]{64}$/.test(cleanSignature)) {
    return false;
  }

  const expected = await computeRazorpaySignature({
    orderId: cleanOrderId,
    paymentId: cleanPaymentId,
    keySecret: cleanSecret,
  });

  return timingSafeEqualStrings(expected, cleanSignature);
}

/**
 * Sign a short-lived checkout integrity token binding a Razorpay order ID,
 * authoritative paise amount, and Medicsys order number.
 */
export async function createCheckoutIntegrityToken({
  razorpayOrderId,
  amountPaise,
  orderNumber,
  secret,
  ttlMs = CHECKOUT_TOKEN_TTL_MS,
}) {
  const expiresAtMs = Date.now() + ttlMs;
  const payload = `rzp_checkout:${razorpayOrderId}:${amountPaise}:${orderNumber}:${expiresAtMs}`;
  const sig = await hmacSha256Hex(payload, secret);
  return `${orderNumber}.${expiresAtMs}.${sig}`;
}

/**
 * Verify a checkout integrity token against the submitted order's Razorpay order ID and amount.
 */
export async function verifyCheckoutIntegrityToken({
  token,
  razorpayOrderId,
  amountPaise,
  secret,
}) {
  if (typeof token !== 'string' || typeof secret !== 'string' || !secret.trim()) {
    return { ok: false, error: 'Invalid payment verification session.' };
  }

  const parts = token.trim().split('.');
  if (parts.length !== 3) {
    return { ok: false, error: 'Malformed payment verification session.' };
  }

  const [orderNumber, expiresRaw, sig] = parts;
  const expiresAtMs = Number.parseInt(expiresRaw, 10);
  if (
    !orderNumber ||
    !/^[A-Za-z0-9-]+$/.test(orderNumber) ||
    !Number.isFinite(expiresAtMs) ||
    !/^[0-9a-f]{64}$/i.test(sig)
  ) {
    return { ok: false, error: 'Malformed payment verification session.' };
  }

  if (Date.now() > expiresAtMs) {
    return { ok: false, error: 'Payment session expired. Please retry checkout.' };
  }

  const payload = `rzp_checkout:${razorpayOrderId}:${amountPaise}:${orderNumber}:${expiresAtMs}`;
  const expectedSig = await hmacSha256Hex(payload, secret);
  if (!timingSafeEqualStrings(expectedSig, sig.toLowerCase())) {
    return {
      ok: false,
      error: 'Order amount changed after payment initiation. Please contact support or retry.',
    };
  }

  return { ok: true, orderNumber };
}

/**
 * Resolve optional Razorpay Webhook secret cleanly from environment variables.
 */
export function resolveRazorpayWebhookSecret(env) {
  return cleanRazorpayCredential(env?.RAZORPAY_WEBHOOK_SECRET || '');
}

/**
 * Verify Razorpay webhook `X-Razorpay-Signature` header in constant time
 * over the exact raw request body bytes.
 */
export async function verifyRazorpayWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (
    typeof rawBody !== 'string' ||
    typeof signature !== 'string' ||
    typeof webhookSecret !== 'string'
  ) {
    return false;
  }

  const cleanSig = signature.trim().toLowerCase();
  const cleanSecret = webhookSecret.trim();
  if (!rawBody || !cleanSecret || !/^[0-9a-f]{64}$/.test(cleanSig)) {
    return false;
  }

  const expected = await hmacSha256Hex(rawBody, cleanSecret);
  return timingSafeEqualStrings(expected, cleanSig);
}

function sanitizeRazorpayNotes(notes) {
  const clean = {};
  if (!notes || typeof notes !== 'object') return clean;
  for (const [key, val] of Object.entries(notes)) {
    if (Object.keys(clean).length >= 15) break;
    const k = String(key).trim().slice(0, 40);
    const v = String(val ?? '').trim().slice(0, 250);
    if (k && v) clean[k] = v;
  }
  return clean;
}

function buildRazorpayUpstreamError(response, data, fallbackLabel, keyId) {
  const rawMsg = String(data?.error?.description || data?.error?.reason || '').trim();
  const isAuthFailure =
    response.status === 401 ||
    response.status === 403 ||
    /^authentication failed$/i.test(rawMsg);

  if (isAuthFailure) {
    const keyMode = String(keyId || '').startsWith('rzp_live_')
      ? 'live'
      : String(keyId || '').startsWith('rzp_test_')
        ? 'test'
        : 'custom';
    const err = new Error(
      `Razorpay gateway authentication failed (${keyMode} mode). Verify that the configured Razorpay Key ID and Key Secret are a matching active pair, or choose Offline Payment.`
    );
    err.status = 502;
    return err;
  }

  const msg = rawMsg || `${fallbackLabel} (${response.status}).`;
  const err = new Error(msg);
  err.status = response.status >= 400 && response.status < 500 ? 400 : 502;
  return err;
}

/**
 * Create a Razorpay Order via `POST /v1/orders`.
 */
export async function createRazorpayOrder({
  keyId,
  keySecret,
  amountPaise,
  currency = 'INR',
  receipt,
  notes = {},
  request,
  env,
}) {
  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    const err = new Error('Minimum online payment amount is ₹1.00.');
    err.status = 400;
    throw err;
  }

  const apiBase = resolveRazorpayApiBase(request, env);
  let response;
  try {
    response = await fetch(`${apiBase}/v1/orders`, {
      method: 'POST',
      headers: {
        Authorization: buildRazorpayAuthHeader(keyId, keySecret),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt: String(receipt || '').slice(0, 40),
        notes: sanitizeRazorpayNotes(notes),
      }),
    });
  } catch {
    const err = new Error('Unable to reach Razorpay payment gateway. Please retry.');
    err.status = 502;
    throw err;
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.id) {
    throw buildRazorpayUpstreamError(response, data, 'Razorpay order creation failed', keyId);
  }

  return data;
}

/**
 * Fetch an existing Razorpay Order via `GET /v1/orders/{order_id}` to verify amount & currency.
 */
export async function fetchRazorpayOrder({
  keyId,
  keySecret,
  razorpayOrderId,
  request,
  env,
}) {
  const cleanId = String(razorpayOrderId || '').trim();
  if (!cleanId || !/^order_[A-Za-z0-9]+$/.test(cleanId)) {
    const err = new Error('Invalid Razorpay order ID.');
    err.status = 400;
    throw err;
  }

  const apiBase = resolveRazorpayApiBase(request, env);
  let response;
  try {
    response = await fetch(`${apiBase}/v1/orders/${encodeURIComponent(cleanId)}`, {
      method: 'GET',
      headers: {
        Authorization: buildRazorpayAuthHeader(keyId, keySecret),
      },
    });
  } catch {
    const err = new Error('Unable to reach Razorpay to verify payment order.');
    err.status = 502;
    throw err;
  }

  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.id) {
    throw buildRazorpayUpstreamError(response, data, 'Razorpay order verification failed', keyId);
  }

  return data;
}
