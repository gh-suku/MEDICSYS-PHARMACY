/**
 * HTTP request/response helpers for Cloudflare Worker auth API routes.
 */

export const SESSION_COOKIE_NAME = 'medicsys_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const SHORT_SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 hours
export const ADMIN_SESSION_COOKIE_NAME = 'medicsys_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

/**
 * Apply strict anti-indexing, anti-caching, and framing protection headers for admin endpoints & pages.
 */
export function applyAdminSecurityHeaders(headers) {
  headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  headers.set('Pragma', 'no-cache');
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  return headers;
}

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
 * Create a JSON response hardened with admin security headers.
 */
export function adminJsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  applyAdminSecurityHeaders(headers);
  return new Response(JSON.stringify(data), { status, headers });
}

export function adminErrorResponse(message, status = 400, extra = {}, extraHeaders = {}) {
  return adminJsonResponse({ ok: false, error: message, ...extra }, status, extraHeaders);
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

/**
 * Build a Set-Cookie header string for the isolated admin session cookie.
 */
export function buildAdminSessionCookie(value, { request, clear = false } = {}) {
  const parts = [
    `${ADMIN_SESSION_COOKIE_NAME}=${clear ? '' : encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
  ];

  if (clear) {
    parts.push('Max-Age=0');
  } else {
    parts.push(`Max-Age=${ADMIN_SESSION_TTL_SECONDS}`);
  }

  if (request && isSecureRequest(request)) {
    parts.push('Secure');
  }

  return parts.join('; ');
}

/**
 * Enforce same-origin checks on state-changing admin requests to block cross-site CSRF.
 */
export function verifySameOriginMutation(request) {
  let requestOrigin = '';
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    return { ok: false, error: 'Invalid request origin.' };
  }

  const secFetchSite = String(request.headers.get('Sec-Fetch-Site') || '')
    .trim()
    .toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return { ok: false, error: 'Cross-site requests to admin endpoints are forbidden.' };
  }

  const originHeader = request.headers.get('Origin');
  if (originHeader) {
    try {
      if (new URL(originHeader).origin !== requestOrigin) {
        return { ok: false, error: 'Cross-origin requests to admin endpoints are forbidden.' };
      }
    } catch {
      return { ok: false, error: 'Invalid Origin header.' };
    }
  } else {
    const refererHeader = request.headers.get('Referer');
    if (refererHeader) {
      try {
        if (new URL(refererHeader).origin !== requestOrigin) {
          return { ok: false, error: 'Cross-origin referer on admin request is forbidden.' };
        }
      } catch {
        return { ok: false, error: 'Invalid Referer header.' };
      }
    }
  }

  return { ok: true };
}
