/**
 * QR verification token signing, URL construction, and SVG generation
 * for Home Delivery orders, Doctor Consultancy bookings, and Lab Test bookings.
 */

import qrcode from 'qrcode-generator';
import { digestWithOptionalSecret, timingSafeEqualStrings } from './crypto.js';

function normalizeNameForToken(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Create a compact deterministic HMAC verification token bound to entity kind, ID/number, and customer name.
 */
export async function createQrVerificationToken({ kind, refNumber, customerName, env }) {
  const secret = String(
    env?.AUTH_SESSION_SECRET || env?.RAZORPAY_KEY_SECRET || env?.SUPABASE_SECRET_KEY || ''
  ).trim();
  const payload = `medicsys_qr:${String(kind)}:${String(refNumber).trim().toUpperCase()}:${normalizeNameForToken(
    customerName
  )}`;
  const digest = await digestWithOptionalSecret(payload, secret);
  const rawHex = digest.split(':')[1] || digest;
  return `MQR-${rawHex.slice(0, 16).toUpperCase()}`;
}

/**
 * Verify a QR token in constant time against either the stored token or derived HMAC token.
 */
export async function verifyQrVerificationToken({
  providedToken,
  storedToken = '',
  kind,
  refNumber,
  customerName,
  env,
}) {
  const cleanProvided = String(providedToken || '').trim().toUpperCase();
  if (!cleanProvided) return false;

  const cleanStored = String(storedToken || '').trim().toUpperCase();
  if (cleanStored && timingSafeEqualStrings(cleanProvided, cleanStored)) {
    return true;
  }

  const expected = await createQrVerificationToken({ kind, refNumber, customerName, env });
  return timingSafeEqualStrings(cleanProvided, expected);
}

/**
 * Resolve public site origin from Request for generating scannable QR verification links.
 */
export function resolvePublicOrigin(request) {
  try {
    if (request?.url) {
      return new URL(request.url).origin;
    }
  } catch {
    // Fall back to canonical site URL
  }
  return 'https://medicsyspharmacy.in';
}

/**
 * Build a scannable `/scan-qr` URL encoding type, reference number, customer/patient name, and token.
 */
export function buildQrScanUrl({ origin = 'https://medicsyspharmacy.in', kind, refNumber, customerName, token }) {
  const url = new URL('/scan-qr', origin);
  url.searchParams.set('type', String(kind || 'order'));
  url.searchParams.set('id', String(refNumber || ''));
  url.searchParams.set('name', String(customerName || ''));
  if (token) {
    url.searchParams.set('token', String(token));
  }
  return url.toString();
}

/**
 * Render an inline SVG string for any QR payload (safe for emails or SSR).
 */
export function generateQrSvgMarkup(text, { cellSize = 4, margin = 2 } = {}) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text || 'https://medicsyspharmacy.in/scan-qr'));
  qr.make();
  return qr.createSvgTag({ cellSize, margin, scalable: true });
}
