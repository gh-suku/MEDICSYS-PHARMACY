/**
 * Input normalization and validation helpers shared across Worker auth endpoints.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OTP_REGEX = /^\d{6}$/;

/**
 * Trim and collapse internal whitespace for display names.
 */
export function normalizeFullName(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * Normalize and validate an email address.
 */
export function normalizeEmail(value) {
  if (typeof value !== 'string') return '';
  return value.trim().toLowerCase();
}

export function isValidEmail(email) {
  return Boolean(email && email.length <= 254 && EMAIL_REGEX.test(email));
}

/**
 * Normalize phone numbers so +91 98XXXXXXXX, 098XXXXXXXX, and 98XXXXXXXX match consistently.
 */
export function normalizePhone(value) {
  if (typeof value !== 'string') return '';
  const compact = value.trim().replace(/[\s\-().]/g, '');
  if (!compact) return '';

  if (/^\+\d{8,15}$/.test(compact)) {
    return compact;
  }
  if (/^\d{10}$/.test(compact)) {
    return `+91${compact}`;
  }
  if (/^0\d{10}$/.test(compact)) {
    return `+91${compact.slice(1)}`;
  }
  if (/^91\d{10}$/.test(compact)) {
    return `+${compact}`;
  }
  if (/^\d{8,15}$/.test(compact)) {
    return `+${compact}`;
  }
  return '';
}

/**
 * Validate password strength constraints.
 */
export function validatePassword(password) {
  if (typeof password !== 'string') {
    return 'Password is required.';
  }
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  return '';
}

/**
 * Validate a 6-digit numeric OTP code.
 */
export function normalizeOtpCode(value) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

export function isValidOtpCode(code) {
  return OTP_REGEX.test(code);
}

/**
 * Mask an email address for UI feedback (e.g., su***@medicsyspharmacy.in).
 */
export function maskEmail(email) {
  const [localPart, domain] = String(email || '').split('@');
  if (!localPart || !domain) return email;
  if (localPart.length <= 2) {
    return `${localPart[0]}***@${domain}`;
  }
  return `${localPart.slice(0, 2)}***${localPart.slice(-1)}@${domain}`;
}
