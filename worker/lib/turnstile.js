/**
 * Server-side Cloudflare Turnstile verification via Siteverify API.
 */

import { getClientIp } from './http.js';

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

function resolveVerifyEndpoint(request, env) {
  const devProxyUrl = String(env?.DEV_TURNSTILE_VERIFY_URL || '').trim();
  if (!devProxyUrl || !request) {
    return TURNSTILE_VERIFY_URL;
  }

  try {
    const reqHost = new URL(request.url).hostname;
    const proxyUrl = new URL(devProxyUrl);
    if (
      (reqHost === 'localhost' || reqHost === '127.0.0.1') &&
      proxyUrl.protocol === 'http:' &&
      proxyUrl.hostname === '127.0.0.1'
    ) {
      return devProxyUrl;
    }
  } catch {
    // Fall back to direct Cloudflare endpoint if URL parsing fails
  }

  return TURNSTILE_VERIFY_URL;
}

/**
 * Validate a client Turnstile response token with Cloudflare.
 */
export async function verifyTurnstileToken({ token, request, env, expectedAction }) {
  const secret = String(env?.TURNSTILE_SECRET_KEY || '').trim();
  if (!secret) {
    return {
      ok: false,
      status: 503,
      error:
        'Cloudflare Turnstile secret key (TURNSTILE_SECRET_KEY) is not configured on the server.',
    };
  }

  const trimmedToken = typeof token === 'string' ? token.trim() : '';
  if (!trimmedToken) {
    return {
      ok: false,
      status: 400,
      error: 'Please complete the Cloudflare Turnstile verification before continuing.',
    };
  }

  const payload = {
    secret,
    response: trimmedToken,
  };
  const clientIp = request ? getClientIp(request) : '';
  if (clientIp) {
    payload.remoteip = clientIp;
  }

  let verifyRes;
  try {
    const verifyEndpoint = resolveVerifyEndpoint(request, env);
    verifyRes = await fetch(verifyEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Unable to reach Cloudflare Turnstile verification service. Please retry.',
    };
  }

  const data = await verifyRes.json().catch(() => null);
  if (!verifyRes.ok || !data) {
    return {
      ok: false,
      status: 502,
      error: 'Cloudflare Turnstile verification returned an invalid response.',
    };
  }

  if (!data.success) {
    const errorCodes = Array.isArray(data['error-codes']) ? data['error-codes'] : [];
    const expiredOrDuplicate =
      errorCodes.includes('timeout-or-duplicate') || errorCodes.includes('invalid-input-response');

    return {
      ok: false,
      status: 400,
      error: expiredOrDuplicate
        ? 'Security check expired or was already used. Please complete Turnstile again.'
        : 'Cloudflare Turnstile verification failed. Please retry.',
      codes: errorCodes,
    };
  }

  if (expectedAction && data.action && data.action !== expectedAction) {
    return {
      ok: false,
      status: 400,
      error: 'Security check action mismatch. Please refresh Turnstile and try again.',
    };
  }

  return { ok: true, hostname: data.hostname || '' };
}
