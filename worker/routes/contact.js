/**
 * Public Contact / Support Enquiry API Route:
 * - `POST /api/contact`: Verifies Turnstile challenge, validates customer details,
 *   and emails the enquiry directly to `raju@medicsyspharmacy.in`.
 */

import { checkRateLimit, resolveDatabase } from '../lib/db.js';
import {
  errorResponse,
  getClientIp,
  jsonResponse,
  parseJsonBody,
  verifySameOriginMutation,
} from '../lib/http.js';
import { CONTACT_RECIPIENT_EMAIL, sendContactEnquiryEmail } from '../lib/mailjet.js';
import { verifyTurnstileToken } from '../lib/turnstile.js';
import {
  isValidEmail,
  normalizeEmail,
  normalizeFullName,
  normalizePhone,
} from '../lib/validation.js';

function normalizeMessageText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function generateEnquiryRef() {
  return `ENQ-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto
    .randomUUID()
    .slice(0, 6)
    .toUpperCase()}`;
}

export async function handleContactApi(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== '/api/contact') {
    return null;
  }

  if (request.method.toUpperCase() !== 'POST') {
    return errorResponse('Method not allowed. Use POST to send an enquiry.', 405, {}, {
      Allow: 'POST',
    });
  }

  const originCheck = verifySameOriginMutation(request);
  if (!originCheck.ok) {
    return errorResponse(originCheck.error, 403);
  }

  const dbCheck = resolveDatabase(env);
  if (dbCheck.ok) {
    const clientIp = getClientIp(request) || 'unknown';
    const rate = await checkRateLimit(dbCheck.db, {
      key: `ip:contact:${clientIp}`,
      limit: 15,
      windowSeconds: 60,
      blockSeconds: 300,
    });
    if (!rate.allowed) {
      return errorResponse(
        'Too many enquiry submissions. Please wait a few minutes and try again.',
        429,
        {},
        { 'Retry-After': String(rate.retryAfterSeconds) }
      );
    }
  }

  const parsed = await parseJsonBody(request, 16 * 1024);
  if (!parsed.ok) {
    return errorResponse(parsed.error, parsed.status);
  }

  const { name, fullName, phoneOrEmail, contact, message, turnstileToken } = parsed.data;

  const turnstile = await verifyTurnstileToken({
    token: turnstileToken,
    request,
    env,
    expectedAction: 'contact_enquiry',
  });
  if (!turnstile.ok) {
    return errorResponse(turnstile.error, turnstile.status, { codes: turnstile.codes });
  }

  const cleanName = normalizeFullName(name ?? fullName);
  if (cleanName.length < 2 || cleanName.length > 100) {
    return errorResponse('Please enter your full name (2 to 100 characters).', 400);
  }

  const rawContact = typeof (phoneOrEmail ?? contact) === 'string'
    ? (phoneOrEmail ?? contact).trim()
    : '';

  let contactType = '';
  let contactValue = '';
  if (rawContact.includes('@')) {
    const cleanEmail = normalizeEmail(rawContact);
    if (isValidEmail(cleanEmail)) {
      contactType = 'email';
      contactValue = cleanEmail;
    }
  } else {
    const cleanPhone = normalizePhone(rawContact);
    if (cleanPhone) {
      contactType = 'phone';
      contactValue = cleanPhone;
    }
  }

  if (!contactValue) {
    return errorResponse(
      'Please enter a valid 10-digit mobile number or email address.',
      400
    );
  }

  const cleanMessage = normalizeMessageText(message);
  if (cleanMessage.length < 5) {
    return errorResponse('Please enter your enquiry message (at least 5 characters).', 400);
  }
  if (cleanMessage.length > 2000) {
    return errorResponse('Enquiry message must be 2000 characters or fewer.', 400);
  }

  const enquiryRef = generateEnquiryRef();
  const submittedAt = new Date().toISOString();

  const mailResult = await sendContactEnquiryEmail({
    name: cleanName,
    contactValue,
    contactType,
    message: cleanMessage,
    enquiryRef,
    submittedAt,
    request,
    env,
  });

  if (!mailResult.ok) {
    return errorResponse(mailResult.error, mailResult.status || 502);
  }

  return jsonResponse(
    {
      ok: true,
      referenceNumber: enquiryRef,
      recipient: CONTACT_RECIPIENT_EMAIL,
      message: `Thank you! Your enquiry (${enquiryRef}) has been sent to our pharmacy desk.`,
    },
    201
  );
}
