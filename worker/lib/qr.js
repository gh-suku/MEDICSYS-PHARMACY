/**
 * QR verification token signing, 2-stage URL construction, SVG markup,
 * and zero-dependency PNG QR image generation for Home Delivery orders,
 * Doctor Consultancy bookings, and Lab Test bookings.
 */

import qrcode from 'qrcode-generator';
import { digestWithOptionalSecret, timingSafeEqualStrings } from './crypto.js';

function normalizeNameForToken(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function normalizeQrStage(stage) {
  return String(stage || '').trim().toLowerCase() === 'dispatch' ? 'dispatch' : 'delivery';
}

/**
 * Create a compact deterministic HMAC verification token bound to entity kind, ID/number,
 * customer name, and optional QR stage (`delivery` for customer handover, `dispatch` for rider pickup).
 */
export async function createQrVerificationToken({
  kind,
  refNumber,
  customerName,
  stage = 'delivery',
  env,
}) {
  const secret = String(
    env?.AUTH_SESSION_SECRET || env?.RAZORPAY_KEY_SECRET || env?.SUPABASE_SECRET_KEY || ''
  ).trim();
  const cleanStage = normalizeQrStage(stage);
  const cleanRef = String(refNumber).trim().toUpperCase();
  const cleanName = normalizeNameForToken(customerName);
  const payload =
    cleanStage === 'dispatch'
      ? `medicsys_qr:dispatch:${String(kind)}:${cleanRef}:${cleanName}`
      : `medicsys_qr:${String(kind)}:${cleanRef}:${cleanName}`;
  const digest = await digestWithOptionalSecret(payload, secret);
  const rawHex = digest.split(':')[1] || digest;
  return cleanStage === 'dispatch'
    ? `MQR-D-${rawHex.slice(0, 14).toUpperCase()}`
    : `MQR-${rawHex.slice(0, 16).toUpperCase()}`;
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
  stage = 'delivery',
  env,
}) {
  const cleanProvided = String(providedToken || '').trim().toUpperCase();
  if (!cleanProvided) return false;

  const cleanStage = normalizeQrStage(stage);
  if (cleanStage === 'dispatch') {
    const expectedDispatch = await createQrVerificationToken({
      kind,
      refNumber,
      customerName,
      stage: 'dispatch',
      env,
    });
    return timingSafeEqualStrings(cleanProvided, expectedDispatch);
  }

  const cleanStored = String(storedToken || '').trim().toUpperCase();
  if (cleanStored && timingSafeEqualStrings(cleanProvided, cleanStored)) {
    return true;
  }

  const expected = await createQrVerificationToken({
    kind,
    refNumber,
    customerName,
    stage: 'delivery',
    env,
  });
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
 * Build a scannable `/scan-qr` URL encoding type, reference number, customer/patient name,
 * optional stage (`dispatch` for rider pickup), and HMAC token.
 */
export function buildQrScanUrl({
  origin = 'https://medicsyspharmacy.in',
  kind,
  refNumber,
  customerName,
  token,
  stage = '',
}) {
  const url = new URL('/scan-qr', origin);
  url.searchParams.set('type', String(kind || 'order'));
  url.searchParams.set('id', String(refNumber || ''));
  url.searchParams.set('name', String(customerName || ''));
  if (stage === 'dispatch') {
    url.searchParams.set('stage', 'dispatch');
  }
  if (token) {
    url.searchParams.set('token', String(token));
  }
  return url.toString();
}

/**
 * Render an inline SVG string for any QR payload (safe for browser UI or SSR).
 */
export function generateQrSvgMarkup(text, { cellSize = 4, margin = 2 } = {}) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text || 'https://medicsyspharmacy.in/scan-qr'));
  qr.make();
  return qr.createSvgTag({ cellSize, margin, scalable: true });
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32Bytes(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32Bytes(bytes) {
  let s1 = 1;
  let s2 = 0;
  const MOD = 65521;
  for (let i = 0; i < bytes.length; i += 1) {
    s1 = (s1 + bytes[i]) % MOD;
    s2 = (s2 + s1) % MOD;
  }
  return ((s2 << 16) | s1) >>> 0;
}

function makePngChunk(typeAscii, dataBytes) {
  const typeBytes = new Uint8Array(4);
  for (let i = 0; i < 4; i += 1) {
    typeBytes[i] = typeAscii.charCodeAt(i);
  }
  const chunk = new Uint8Array(12 + dataBytes.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, dataBytes.length, false);
  chunk.set(typeBytes, 4);
  chunk.set(dataBytes, 8);
  const crc = crc32Bytes(chunk.subarray(4, 8 + dataBytes.length));
  view.setUint32(8 + dataBytes.length, crc, false);
  return chunk;
}

function buildStoredZlibStream(rawBytes) {
  const maxBlock = 65535;
  const blockCount = Math.max(1, Math.ceil(rawBytes.length / maxBlock));
  const out = new Uint8Array(2 + rawBytes.length + blockCount * 5 + 4);
  let pos = 0;
  // Standard zlib header (CMF=0x78, FLG=0x01; 0x7801 % 31 === 0)
  out[pos++] = 0x78;
  out[pos++] = 0x01;

  let offset = 0;
  for (let i = 0; i < blockCount; i += 1) {
    const len = Math.min(maxBlock, rawBytes.length - offset);
    const isFinal = i === blockCount - 1 ? 1 : 0;
    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    const nlen = ~len & 0xffff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    if (len > 0) {
      out.set(rawBytes.subarray(offset, offset + len), pos);
      pos += len;
      offset += len;
    }
  }

  const adler = adler32Bytes(rawBytes);
  const view = new DataView(out.buffer);
  view.setUint32(pos, adler, false);
  return out;
}

/**
 * Generate a crisp, zero-dependency 1-bit indexed PNG QR image (`Uint8Array`)
 * compatible with Cloudflare Workers and Mailjet inline CID email attachments.
 */
export function generateQrPngBytes(
  text,
  { scale = 6, margin = 3, darkRgb = [6, 75, 50], lightRgb = [255, 255, 255] } = {}
) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text || 'https://medicsyspharmacy.in/scan-qr'));
  qr.make();

  const modules = qr.getModuleCount();
  const safeScale = Math.max(2, Math.min(12, Math.round(scale)));
  const safeMargin = Math.max(1, Math.min(8, Math.round(margin)));
  const size = (modules + safeMargin * 2) * safeScale;
  const rowDataBytes = Math.ceil(size / 8);
  const stride = 1 + rowDataBytes;
  const scanlines = new Uint8Array(stride * size);

  for (let r = 0; r < modules; r += 1) {
    for (let c = 0; c < modules; c += 1) {
      if (!qr.isDark(r, c)) continue;
      const yStart = (r + safeMargin) * safeScale;
      const xStart = (c + safeMargin) * safeScale;
      for (let dy = 0; dy < safeScale; dy += 1) {
        const rowOffset = (yStart + dy) * stride;
        for (let dx = 0; dx < safeScale; dx += 1) {
          const px = xStart + dx;
          scanlines[rowOffset + 1 + (px >> 3)] |= 1 << (7 - (px & 7));
        }
      }
    }
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, size, false);
  ihdrView.setUint32(4, size, false);
  ihdr[8] = 1; // 1-bit per pixel
  ihdr[9] = 3; // indexed color palette
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const plte = new Uint8Array([
    lightRgb[0] & 0xff,
    lightRgb[1] & 0xff,
    lightRgb[2] & 0xff,
    darkRgb[0] & 0xff,
    darkRgb[1] & 0xff,
    darkRgb[2] & 0xff,
  ]);

  const idatBytes = buildStoredZlibStream(scanlines);
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = [
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('PLTE', plte),
    makePngChunk('IDAT', idatBytes),
    makePngChunk('IEND', new Uint8Array(0)),
  ];

  const totalLen = chunks.reduce((sum, part) => sum + part.length, 0);
  const png = new Uint8Array(totalLen);
  let cursor = 0;
  for (const part of chunks) {
    png.set(part, cursor);
    cursor += part.length;
  }
  return png;
}

export function generateQrPngBase64(text, opts = {}) {
  const bytes = generateQrPngBytes(text, opts);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
