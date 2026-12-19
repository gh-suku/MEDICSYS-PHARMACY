/**
 * HTTP request/response helpers for Cloudflare Worker auth API routes.
 */

export const SESSION_COOKIE_NAME = 'medicsys_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
export const SESSION_IDLE_TIMEOUT_SECONDS = 7 * 24 * 60 * 60; // 7 days idle timeout
export const SHORT_SESSION_TTL_SECONDS = 24 * 60 * 60; // 24 hours
export const ADMIN_SESSION_COOKIE_NAME = 'medicsys_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours
const INDEX_FONT_ONLOAD_HASH = "'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='";

/**
 * Build a restrictive Content-Security-Policy for storefront and admin HTML responses.
 */
export function buildContentSecurityPolicy({ isAdmin = false, isLocalDev = false } = {}) {
  const connectExtra = isLocalDev
    ? ' http://127.0.0.1:* http://localhost:* ws://127.0.0.1:* ws://localhost:*'
    : '';
  // CSP ignores 'unsafe-inline' whenever a hash or nonce is present, which blocks Vite's inline
  // React Refresh preamble in local dev. Only attach the production onload hash outside local dev.
  const storefrontScriptSrc = isLocalDev
    ? "script-src 'self' https://checkout.razorpay.com https://challenges.cloudflare.com https://www.googletagmanager.com 'unsafe-inline'"
    : `script-src 'self' https://checkout.razorpay.com https://challenges.cloudflare.com https://www.googletagmanager.com 'unsafe-hashes' ${INDEX_FONT_ONLOAD_HASH}`;
  const adminScriptSrc = isLocalDev
    ? "script-src 'self' https://challenges.cloudflare.com 'unsafe-inline'"
    : `script-src 'self' https://challenges.cloudflare.com 'unsafe-hashes' ${INDEX_FONT_ONLOAD_HASH}`;

  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    isAdmin ? adminScriptSrc : storefrontScriptSrc,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.supabase.co https://www.google-analytics.com https://www.googletagmanager.com",
    isAdmin
      ? `connect-src 'self' https://*.supabase.co https://challenges.cloudflare.com${connectExtra}`
      : `connect-src 'self' https://*.supabase.co https://api.razorpay.com https://*.razorpay.com https://challenges.cloudflare.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com${connectExtra}`,
    isAdmin
      ? "frame-src 'self' https://challenges.cloudflare.com"
      : "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com https://challenges.cloudflare.com https://www.google.com https://maps.google.com",
    "media-src 'self' blob:",
  ];
  return directives.join('; ');
}

function isLocalHostname(request) {
  try {
    const host = new URL(request.url).hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

/**
 * Apply baseline security headers for public HTML & static document responses.
 */
export function applyPublicSecurityHeaders(
  headers,
  { request = null, isHtml = false, referrerPolicy = '' } = {}
) {
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(self)');
  if (referrerPolicy) {
    headers.set('Referrer-Policy', referrerPolicy);
  } else if (!headers.has('Referrer-Policy')) {
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  if (request && isSecureRequest(request)) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  if (isHtml && !headers.has('Content-Security-Policy')) {
    headers.set(
      'Content-Security-Policy',
      buildContentSecurityPolicy({ isAdmin: false, isLocalDev: Boolean(request && isLocalHostname(request)) })
    );
  }
  return headers;
}

/**
 * Apply strict anti-indexing, anti-caching, and framing protection headers for admin endpoints & pages.
 */
export function applyAdminSecurityHeaders(headers, { request = null, isHtml = false } = {}) {
  headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  headers.set('Pragma', 'no-cache');
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  if (request && isSecureRequest(request)) {
    headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  if (isHtml && !headers.has('Content-Security-Policy')) {
    headers.set(
      'Content-Security-Policy',
      buildContentSecurityPolicy({ isAdmin: true, isLocalDev: Boolean(request && isLocalHostname(request)) })
    );
  }
  return headers;
}

/**
 * Create a JSON response with security-appropriate defaults.
 */
export function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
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
 * Read a raw text/JSON request body with strict byte limit (used for HMAC webhooks).
 */
export async function readRawRequestBody(request, maxBytes = 128 * 1024) {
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

  if (new TextEncoder().encode(rawText).byteLength > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload is too large.' };
  }

  return { ok: true, rawText };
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
    return { ok: false, error: 'Cross-site state-changing requests are forbidden.' };
  }

  const originHeader = request.headers.get('Origin');
  if (originHeader) {
    try {
      if (new URL(originHeader).origin !== requestOrigin) {
        return { ok: false, error: 'Cross-origin state-changing requests are forbidden.' };
      }
    } catch {
      return { ok: false, error: 'Invalid Origin header.' };
    }
  } else {
    const refererHeader = request.headers.get('Referer');
    if (refererHeader) {
      try {
        if (new URL(refererHeader).origin !== requestOrigin) {
          return { ok: false, error: 'Cross-origin referer on mutation request is forbidden.' };
        }
      } catch {
        return { ok: false, error: 'Invalid Referer header.' };
      }
    }
  }

  return { ok: true };
}
