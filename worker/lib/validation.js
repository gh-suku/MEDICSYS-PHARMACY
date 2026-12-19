/**
 * Input normalization and validation helpers shared across Worker auth endpoints.
 */

// Strict email syntax blocking whitespace, quotes, commas, parens, brackets, and control chars
// to prevent PostgREST filter injection and header/HTML injection while accepting valid RFC emails.
const EMAIL_REGEX =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}$/i;
const OTP_REGEX = /^\d{6}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const COMMON_WEAK_PASSWORDS = new Set([
  'password',
  'password1',
  '12345678',
  '123456789',
  '1234567890',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'letmein123',
  'welcome123',
]);

/**
 * Strip ASCII control characters (preserving optional newlines/tabs if needed) cleanly.
 */
export function stripControlChars(value, { preserveNewlines = false } = {}) {
  if (typeof value !== 'string') return '';
  return Array.from(value)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      if (preserveNewlines && (code === 9 || code === 10 || code === 13)) return true;
      return code >= 32 && code !== 127;
    })
    .join('');
}

/**
 * Decode a URL component without throwing URIError on malformed percent-encoding.
 */
export function safeDecodeURIComponent(value) {
  if (typeof value !== 'string') return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
}

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Trim and collapse internal whitespace for display names.
 */
export function normalizeFullName(value) {
  if (typeof value !== 'string') return '';
  return stripControlChars(value).trim().replace(/\s+/g, ' ');
}

/**
 * Normalize and validate an email address.
 */
export function normalizeEmail(value) {
  if (typeof value !== 'string') return '';
  return stripControlChars(value).trim().toLowerCase();
}

export function isValidEmail(email) {
  if (!email || typeof email !== 'string' || email.length > 254 || email.includes('..')) {
    return false;
  }
  return EMAIL_REGEX.test(email);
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
  if (password.includes('\u0000')) {
    return 'Password contains invalid characters.';
  }
  if (COMMON_WEAK_PASSWORDS.has(password.toLowerCase())) {
    return 'Please choose a stronger password that cannot be easily guessed.';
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
