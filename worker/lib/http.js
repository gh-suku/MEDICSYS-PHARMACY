/**
 * HTTP request/response helpers for Cloudflare Worker auth API routes.
 */

export const SESSION_COOKIE_NAME = 'medicsys_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const SHORT_SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 hours

/**
 * Create a JSON response with security-appropriate defaults.
 */
export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers });
}

/**
 * Create a consistent JSON error response.
 */
export function errorResponse(message, status = 400, extra = {}, extraHeaders = {}) {
  return jsonResponse({ ok: false, error: message, ...extra }, status, extraHeaders);
}

/**
 * Parse a JSON request body safely with a basic payload size guard.
 */
export async function parseJsonBody(request, maxBytes = 32 * 1024) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload is too large.' };
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: 'Unable to read request body.' };
  }

  if (rawText.length > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload is too large.' };
  }

  if (!rawText) {
    return { ok: true, data: {} };
  }

  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'JSON request body must be an object.' };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' };
  }
}

/**
 * Extract the best-available client IP address from Cloudflare headers.
 */
export function getClientIp(request) {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return cfIp.trim();
  const forwardedFor = request.headers.get('X-Forwarded-For');
  if (forwardedFor) return forwardedFor.split(',')[0].trim();
  return '';
}

/**
 * Detect whether the incoming request arrived over HTTPS.
 */
export function isSecureRequest(request) {
  try {
    const url = new URL(request.url);
    if (url.protocol === 'https:') return true;
  } catch {
    // Ignore invalid URL
  }
  return request.headers.get('x-forwarded-proto') === 'https';
}

/**
 * Parse the Cookie header into a key/value map.
 */
export function parseCookies(request) {
  const header = request.headers.get('Cookie') || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawValue);
    } catch {
      cookies[key] = rawValue;
    }
  }
  return cookies;
}

/**
 * Build a Set-Cookie header string for the auth session cookie.
 */
export function buildSessionCookie(value, { request, rememberMe = true, clear = false } = {}) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${clear ? '' : encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
  ];

  if (clear) {
    parts.push('Max-Age=0');
  } else if (rememberMe) {
    parts.push(`Max-Age=${SESSION_MAX_AGE_SECONDS}`);
  }

  if (request && isSecureRequest(request)) {
    parts.push('Secure');
  }

  return parts.join('; ');
}
