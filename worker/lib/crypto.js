/**
 * Web Crypto utilities compatible with Cloudflare Workers runtime limits.
 * Note: Cloudflare Workers caps PBKDF2 at 100,000 iterations.
 */

const textEncoder = new TextEncoder();
const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_HASH_BITS = 256;

/**
 * Convert Uint8Array bytes to lowercase hexadecimal.
 */
export function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Convert a hexadecimal string into Uint8Array bytes.
 */
export function hexToBytes(hex) {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Generate cryptographically random bytes encoded as hex.
 */
export function randomHex(byteLength = 16) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/**
 * Generate a URL-safe random token for session cookies.
 */
export function randomToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Generate an unbiased 6-digit numeric OTP using rejection sampling.
 */
export function generateNumericOtp(digits = 6) {
  const mod = 10 ** digits;
  const maxValid = Math.floor(0x1_0000_0000 / mod) * mod;
  const buf = new Uint32Array(1);
  while (true) {
    crypto.getRandomValues(buf);
    if (buf[0] < maxValid) {
      return String(buf[0] % mod).padStart(digits, '0');
    }
  }
}

/**
 * Constant-time byte comparison.
 */
export function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Constant-time string comparison for fixed-length hex digests.
 */
export function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return timingSafeEqualBytes(textEncoder.encode(a), textEncoder.encode(b));
}

async function derivePbkdf2Bytes(password, saltBytes, iterations) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBuffer = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_HASH_BITS
  );
  return new Uint8Array(derivedBuffer);
}

/**
 * Hash a user password using PBKDF2-SHA256 (100,000 iterations).
 */
export async function hashPassword(password) {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const derivedBytes = await derivePbkdf2Bytes(password, saltBytes, PBKDF2_ITERATIONS);
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(saltBytes)}$${bytesToHex(derivedBytes)}`;
}

/**
 * Verify a plaintext password against a stored PBKDF2-SHA256 hash.
 */
export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') {
    return false;
  }

  const iterations = Number.parseInt(parts[1], 10);
  const saltBytes = hexToBytes(parts[2]);
  const expectedBytes = hexToBytes(parts[3]);

  if (!Number.isInteger(iterations) || iterations < 1 || iterations > PBKDF2_ITERATIONS) {
    return false;
  }
  if (!saltBytes || !expectedBytes) {
    return false;
  }

  const actualBytes = await derivePbkdf2Bytes(password, saltBytes, iterations);
  return timingSafeEqualBytes(actualBytes, expectedBytes);
}

/**
 * Compute an HMAC-SHA256 digest when AUTH_SESSION_SECRET is configured,
 * or salted SHA-256 otherwise.
 */
export async function digestWithOptionalSecret(payload, secret) {
  const data = textEncoder.encode(payload);
  if (secret && typeof secret === 'string' && secret.trim().length > 0) {
    const hmacKey = await crypto.subtle.importKey(
      'raw',
      textEncoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sig = await crypto.subtle.sign('HMAC', hmacKey, data);
    return `hmac:${bytesToHex(new Uint8Array(sig))}`;
  }

  const sha = await crypto.subtle.digest('SHA-256', data);
  return `sha256:${bytesToHex(new Uint8Array(sha))}`;
}

/**
 * Hash an OTP code bound to challenge ID, purpose, email, and per-challenge salt.
 */
export async function hashOtp({ challengeId, purpose, email, otpSalt, otpCode, env }) {
  const payload = `${challengeId}:${purpose}:${email}:${otpSalt}:${otpCode}`;
  return digestWithOptionalSecret(payload, env?.AUTH_SESSION_SECRET);
}

/**
 * Hash a raw session cookie token before storing or querying in D1.
 */
export async function hashSessionToken(rawToken, env) {
  return digestWithOptionalSecret(`session:${rawToken}`, env?.AUTH_SESSION_SECRET);
}

/**
 * Hash a raw admin session cookie token with a distinct domain-separated prefix.
 */
export async function hashAdminSessionToken(rawToken, env) {
  return digestWithOptionalSecret(`admin_session:${rawToken}`, env?.AUTH_SESSION_SECRET);
}
