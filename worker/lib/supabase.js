/**
 * Zero-dependency Supabase PostgREST + Storage Bucket HTTP client for Cloudflare Workers.
 * Handles both modern opaque keys (`sb_publishable_...`, `sb_secret_...`) via `apikey`
 * and legacy JWT keys (`anon`, `service_role`) via `apikey` + `Authorization: Bearer`.
 */

export const SUPABASE_CATALOG_BUCKET = 'medicsys-catalog';
export const SUPABASE_PRESCRIPTIONS_BUCKET = 'medicsys-prescriptions';
export const MAX_CATALOG_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

const DISALLOWED_EXECUTABLE_EXT_REGEX =
  /\.(?:html?|xhtml|svgz?|js|mjs|cjs|ts|php\d?|phtml|exe|dll|so|sh|bash|zsh|bat|cmd|ps1|py|rb|pl|jsp|jspx|asp|aspx|cgi|jar|war)$/i;

const DANGEROUS_SVG_CONTENT_REGEX =
  /<\s*script\b|<\s*foreignObject\b|<\s*iframe\b|<\s*object\b|<\s*embed\b|\bon[a-z]{2,32}\s*=|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html/i;

function startsWithBytes(bytes, prefix) {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[i] !== prefix[i]) return false;
  }
  return true;
}

/**
 * Verify uploaded bytes actually match the declared image format and are free of
 * executable/HTML/script spoofing payloads.
 */
function validateImageMagicBytes(bytes, mimeType, fileName = '') {
  const cleanName = String(fileName || '').trim().toLowerCase();
  if (cleanName && DISALLOWED_EXECUTABLE_EXT_REGEX.test(cleanName)) {
    // Allow .svg only when MIME is explicitly image/svg+xml (checked separately via allowSvg)
    if (!(mimeType === 'image/svg+xml' && cleanName.endsWith('.svg'))) {
      return { ok: false, error: 'Unsupported or unsafe file extension.' };
    }
  }

  if (mimeType === 'image/png') {
    const validPng = startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    return validPng
      ? { ok: true }
      : { ok: false, error: 'Uploaded file content does not match a valid PNG image.' };
  }

  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    const validJpeg = startsWithBytes(bytes, [0xff, 0xd8, 0xff]);
    return validJpeg
      ? { ok: true }
      : { ok: false, error: 'Uploaded file content does not match a valid JPEG image.' };
  }

  if (mimeType === 'image/webp') {
    const isRiff = startsWithBytes(bytes, [0x52, 0x49, 0x46, 0x46]); // RIFF
    const isWebp =
      bytes.length >= 12 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50; // WEBP
    return isRiff && isWebp
      ? { ok: true }
      : { ok: false, error: 'Uploaded file content does not match a valid WebP image.' };
  }

  if (mimeType === 'image/svg+xml') {
    const decoded = new TextDecoder().decode(bytes);
    if (!/<\s*svg\b/i.test(decoded)) {
      return { ok: false, error: 'Uploaded file is not a valid SVG image.' };
    }
    if (DANGEROUS_SVG_CONTENT_REGEX.test(decoded)) {
      return {
        ok: false,
        error: 'SVG file contains disallowed active scripts or event handlers.',
      };
    }
    return { ok: true };
  }

  return { ok: false, error: 'Unsupported image format.' };
}

function isServerSecretKey(key) {
  if (!key || typeof key !== 'string') return false;
  if (key.startsWith('sb_secret_')) return true;
  if (key.startsWith('sb_publishable_')) return false;

  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const json = JSON.parse(atob(normalized));
      return json?.role === 'service_role';
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Resolve Supabase project URL, public read key, and server secret key from Worker env.
 */
export function resolveSupabaseConfig(env) {
  const url = String(env?.SUPABASE_URL || env?.supabase_url || '')
    .trim()
    .replace(/\/+$/, '');
  const publicKey = String(
    env?.SUPABASE_ANON_KEY || env?.SUPABASE_PUBLISHABLE_KEY || env?.supabase_api || ''
  ).trim();
  const explicitSecret = String(
    env?.SUPABASE_SECRET_KEY || env?.SUPABASE_SERVICE_ROLE_KEY || env?.supabase_secret || ''
  ).trim();

  const invalidSecretKey = Boolean(explicitSecret && !isServerSecretKey(explicitSecret));
  const secretKey = isServerSecretKey(explicitSecret)
    ? explicitSecret
    : isServerSecretKey(publicKey)
      ? publicKey
      : '';
  const readKey = secretKey || publicKey || explicitSecret;

  return {
    url,
    publicKey,
    secretKey,
    readKey,
    hasReadAccess: Boolean(url && readKey),
    hasWriteAccess: Boolean(url && secretKey),
    invalidSecretKey,
  };
}

/**
 * Build auth headers for Supabase REST / Storage calls.
 * Opaque `sb_publishable_` / `sb_secret_` keys must only be sent in `apikey`
 * (sending them in `Authorization: Bearer` triggers Invalid JWT errors).
 */
export function buildSupabaseHeaders(apiKey, extra = {}) {
  const headers = {
    apikey: apiKey,
    ...extra,
  };
  if (!apiKey.startsWith('sb_') && apiKey.split('.').length === 3) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  return headers;
}

export function isMissingRelationError(err) {
  const code = String(err?.code || '');
  const message = String(err?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('could not find the table') ||
    message.includes('does not exist')
  );
}

export function isMissingColumnError(err) {
  const code = String(err?.code || '');
  const message = String(err?.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (message.includes('could not find') && message.includes('column'))
  );
}

/**
 * Execute a Supabase PostgREST JSON request.
 */
export async function supabaseRestRequest({
  url,
  apiKey,
  path,
  method = 'GET',
  body,
  prefer,
}) {
  const endpoint = `${url}/rest/v1/${path.replace(/^\/+/, '')}`;
  const extraHeaders = {};
  if (body !== undefined) {
    extraHeaders['Content-Type'] = 'application/json';
  }
  if (prefer) {
    extraHeaders.Prefer = prefer;
  }

  let response;
  try {
    response = await fetch(endpoint, {
      method,
      headers: buildSupabaseHeaders(apiKey, extraHeaders),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const err = new Error('Unable to reach Supabase REST endpoint.');
    err.status = 502;
    throw err;
  }

  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const msg =
      parsed?.message ||
      parsed?.error_description ||
      parsed?.error ||
      `Supabase query failed (${response.status}).`;
    const err = new Error(msg);
    err.status = response.status;
    err.code = parsed?.code || '';
    err.details = parsed?.details || '';
    throw err;
  }

  return parsed;
}

/**
 * Parse PostgREST `Content-Range` header (e.g. `0-2/500` or `*\/42`) into total row count.
 */
export function parsePostgrestContentRangeTotal(contentRangeHeader) {
  if (typeof contentRangeHeader !== 'string') return null;
  const slashIdx = contentRangeHeader.lastIndexOf('/');
  if (slashIdx < 0) return null;
  const totalRaw = contentRangeHeader.slice(slashIdx + 1).trim();
  if (!totalRaw || totalRaw === '*') return null;
  const parsed = Number.parseInt(totalRaw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Execute a paginated Supabase PostgREST GET request returning `{ rows, total }`.
 * Requests `Prefer: count=exact` so exact totals come directly from Postgres without
 * transferring all rows across the network.
 */
export async function supabasePagedRestRequest({
  url,
  apiKey,
  path,
  prefer = 'count=exact',
}) {
  const endpoint = `${url}/rest/v1/${path.replace(/^\/+/, '')}`;
  const extraHeaders = {};
  if (prefer) {
    extraHeaders.Prefer = prefer;
  }

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'GET',
      headers: buildSupabaseHeaders(apiKey, extraHeaders),
    });
  } catch {
    const err = new Error('Unable to reach Supabase REST endpoint.');
    err.status = 502;
    throw err;
  }

  const text = await response.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const msg =
      parsed?.message ||
      parsed?.error_description ||
      parsed?.error ||
      `Supabase query failed (${response.status}).`;
    const err = new Error(msg);
    err.status = response.status;
    err.code = parsed?.code || '';
    err.details = parsed?.details || '';
    throw err;
  }

  const rows = Array.isArray(parsed) ? parsed : [];
  const rangeTotal = parsePostgrestContentRangeTotal(response.headers?.get?.('Content-Range'));
  return {
    rows,
    total: rangeTotal !== null ? rangeTotal : rows.length,
    hasExactCount: rangeTotal !== null,
  };
}

/**
 * Retrieve exact row count for a Supabase PostgREST filter with 0 row data transferred.
 * Uses `limit=0` + `Prefer: count=exact` so even mocked GET handlers return cleanly.
 */
export async function supabaseCountRows({ url, apiKey, path }) {
  const cleanPath = path.replace(/^\/+/, '');
  const hasLimit = /(?:^|[?&])limit=/.test(cleanPath);
  const sep = cleanPath.includes('?') ? '&' : '?';
  const countPath = hasLimit ? cleanPath : `${cleanPath}${sep}limit=0`;
  const result = await supabasePagedRestRequest({
    url,
    apiKey,
    path: countPath,
    prefer: 'count=exact',
  });
  return result.hasExactCount ? result.total : result.rows.length;
}

function encodeObjectPath(objectPath) {
  return objectPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Upload an image File/Blob to the public Supabase Storage bucket using the server secret key.
 */
export async function uploadImageToSupabaseBucket({
  url,
  secretKey,
  bucket = SUPABASE_CATALOG_BUCKET,
  folder = 'products',
  slugHint = 'item',
  file,
  allowSvg = true,
}) {
  if (!file || typeof file.arrayBuffer !== 'function') {
    const err = new Error('Please choose a valid image file to upload.');
    err.status = 400;
    throw err;
  }

  if (file.size <= 0) {
    const err = new Error('Uploaded image file is empty.');
    err.status = 400;
    throw err;
  }

  if (file.size > MAX_CATALOG_IMAGE_BYTES) {
    const err = new Error('Product image must be 5 MB or smaller.');
    err.status = 413;
    throw err;
  }

  const mimeType = String(file.type || '').toLowerCase();
  const ext = ALLOWED_IMAGE_MIME_TO_EXT[mimeType];
  if (!ext || (!allowSvg && mimeType === 'image/svg+xml')) {
    const err = new Error(
      allowSvg
        ? 'Only JPEG, PNG, WebP, or SVG images are allowed.'
        : 'Only JPEG, PNG, or WebP photos are allowed.'
    );
    err.status = 400;
    throw err;
  }

  const allowedFolders = new Set(['categories', 'products', 'doctors', 'lab-tests', 'physiotherapy', 'vaccination', 'prescriptions']);
  const cleanFolder = allowedFolders.has(folder) ? folder : 'products';
  const safeSlug = String(slugHint || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item';

  const objectPath = `${cleanFolder}/${crypto.randomUUID()}-${safeSlug}.${ext}`;
  const encodedPath = encodeObjectPath(objectPath);
  const uploadUrl = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
  let fileBytes = await file.arrayBuffer();
  const magicCheck = validateImageMagicBytes(
    new Uint8Array(fileBytes),
    mimeType,
    typeof file.name === 'string' ? file.name : ''
  );
  if (!magicCheck.ok) {
    const err = new Error(magicCheck.error);
    err.status = 400;
    throw err;
  }

  // Safely compact SVG markup on the server without altering vector geometry
  if (mimeType === 'image/svg+xml') {
    try {
      const decoded = new TextDecoder().decode(fileBytes);
      if (decoded.includes('<svg')) {
        const compacted = decoded
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/>\s+</g, '><')
          .replace(/\s{2,}/g, ' ')
          .trim();
        const compactedBytes = new TextEncoder().encode(compacted);
        if (compactedBytes.byteLength > 0 && compactedBytes.byteLength < fileBytes.byteLength) {
          fileBytes = compactedBytes.buffer;
        }
      }
    } catch {
      // Keep original SVG bytes if text decoding fails
    }
  }

  let response;
  try {
    response = await fetch(uploadUrl, {
      method: 'POST',
      headers: buildSupabaseHeaders(secretKey, {
        'Content-Type': mimeType,
        'Cache-Control': '31536000',
        'x-upsert': 'false',
      }),
      body: fileBytes,
    });
  } catch {
    const err = new Error('Unable to reach Supabase Storage service.');
    err.status = 502;
    throw err;
  }

  if (!response.ok) {
    const errJson = await response.json().catch(() => null);
    const msg =
      errJson?.message ||
      errJson?.error ||
      `Supabase Storage upload failed (${response.status}).`;
    const err = new Error(msg);
    err.status = response.status >= 400 && response.status < 500 ? response.status : 502;
    throw err;
  }

  const publicUrl = `${url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${encodedPath}`;
  return {
    bucket,
    objectPath,
    publicUrl,
  };
}

/**
 * Fetch an image/object from a Supabase Storage bucket using the server secret key.
 */
export async function fetchObjectFromSupabaseBucket({
  url,
  secretKey,
  bucket = SUPABASE_PRESCRIPTIONS_BUCKET,
  objectPath,
}) {
  if (!url || !secretKey || !objectPath) {
    const err = new Error('Storage object path is missing.');
    err.status = 404;
    throw err;
  }
  const encodedPath = encodeObjectPath(objectPath);
  const objectUrl = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
  let response;
  try {
    response = await fetch(objectUrl, {
      method: 'GET',
      headers: buildSupabaseHeaders(secretKey),
    });
  } catch {
    const err = new Error('Unable to reach Supabase Storage service.');
    err.status = 502;
    throw err;
  }
  if (!response.ok) {
    const err = new Error('Unable to load stored prescription image.');
    err.status = response.status === 404 ? 404 : 502;
    throw err;
  }
  return {
    body: response.body,
    contentType: response.headers.get('Content-Type') || 'application/octet-stream',
  };
}

const SAFE_INLINE_RASTER_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

/**
 * Build hardened headers for private prescription Storage image responses, preventing
 * SVG script execution or MIME sniffing attacks inside the origin.
 */
export function buildPrivateImageHeaders(rawContentType) {
  const normalized = String(rawContentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const isSafeRaster = SAFE_INLINE_RASTER_MIMES.has(normalized);
  return {
    'Content-Type': isSafeRaster ? (normalized === 'image/jpg' ? 'image/jpeg' : normalized) : 'application/octet-stream',
    'Content-Disposition': isSafeRaster ? 'inline; filename="prescription"' : 'attachment; filename="prescription.bin"',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}

function isSafeObjectPath(objectPath) {
  if (typeof objectPath !== 'string') return false;
  const trimmed = objectPath.trim();
  if (!trimmed || trimmed.startsWith('/') || trimmed.includes('\\') || trimmed.includes('\0')) {
    return false;
  }
  const segments = trimmed.split('/');
  return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

/**
 * Extract the bucket object path from a public Supabase Storage URL when it belongs
 * to the configured project URL and bucket.
 */
export function extractCatalogObjectPathFromUrl(
  imageUrl,
  supabaseUrl,
  bucket = SUPABASE_CATALOG_BUCKET
) {
  if (typeof imageUrl !== 'string' || typeof supabaseUrl !== 'string') return '';
  const cleanBase = supabaseUrl.trim().replace(/\/+$/, '');
  const trimmedUrl = imageUrl.trim();
  if (!cleanBase || !trimmedUrl) return '';

  const prefix = `${cleanBase}/storage/v1/object/public/${encodeURIComponent(bucket)}/`;
  if (!trimmedUrl.startsWith(prefix)) return '';

  const rawRemainder = trimmedUrl.slice(prefix.length).split(/[?#]/)[0];
  if (!rawRemainder) return '';
  try {
    const decoded = rawRemainder
      .split('/')
      .map((seg) => decodeURIComponent(seg))
      .join('/');
    return isSafeObjectPath(decoded) ? decoded : '';
  } catch {
    return '';
  }
}

/**
 * Remove an object from Supabase Storage bucket (used for cleanup on delete, replace, or rollback).
 */
export async function deleteImageFromSupabaseBucket({
  url,
  secretKey,
  bucket = SUPABASE_CATALOG_BUCKET,
  objectPath,
}) {
  if (!url || !secretKey || !isSafeObjectPath(objectPath)) {
    return { ok: false, status: 0, skipped: true };
  }
  const encodedPath = encodeObjectPath(objectPath.trim());
  const deleteUrl = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
  try {
    const response = await fetch(deleteUrl, {
      method: 'DELETE',
      headers: buildSupabaseHeaders(secretKey),
    });
    if (response.ok || response.status === 404) {
      return { ok: true, status: response.status, skipped: false };
    }
    return { ok: false, status: response.status, skipped: false };
  } catch {
    return { ok: false, status: 502, skipped: false };
  }
}

export function serializeCategoryRow(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    badge: row.badge || 'Essential Care',
    subtitle: row.subtitle || '',
    description: row.description || '',
    imageUrl: row.image_url || '/images/products/tablets-capsules.svg',
    imagePath: row.image_path || '',
    displayOrder: Number(row.display_order ?? 10),
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

export function serializeProductRow(row, categoryMap = null) {
  const cat = categoryMap?.get(row.category_id);
  return {
    id: row.id,
    categoryId: row.category_id,
    categorySlug: cat?.slug || '',
    categoryName: cat?.name || row.category_name || '',
    name: row.name,
    slug: row.slug,
    sku: row.sku,
    brand: row.brand || 'Medicsys Care',
    dosageForm: row.dosage_form || 'Tablet',
    packSize: row.pack_size || '',
    price: Number(row.price),
    mrp: Number(row.mrp ?? row.price),
    stockCount: Number(row.stock_count ?? 0),
    requiresPrescription: Boolean(row.requires_prescription),
    imageUrl: row.image_url || cat?.imageUrl || '/images/products/tablets-capsules.svg',
    imagePath: row.image_path || '',
    description: row.description || '',
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

export function serializeDoctorRow(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    slug: row.slug,
    specialty: row.specialty || 'General Physician',
    qualification: row.qualification || 'MBBS',
    experienceYears: Number(row.experience_years ?? 0),
    consultationFeeInr: Number(row.consultation_fee_inr ?? 0),
    serviceScope: row.service_scope || 'both',
    bio: row.bio || '',
    imageUrl: row.image_url || '/images/doctor.png',
    imagePath: row.image_path || '',
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

export function serializeDoctorSlotRow(row) {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    slotDate: row.slot_date,
    slotTime: row.slot_time,
    isBooked: Boolean(row.is_booked),
    bookedAt: row.booked_at || null,
    createdAt: row.created_at,
  };
}

export function serializeDoctorBookingRow(row, doctorMap = null, slotMap = null) {
  const doctor = doctorMap?.get(row.doctor_id);
  const slot = slotMap?.get(row.slot_id);
  return {
    id: row.id,
    bookingNumber: row.booking_number,
    doctorId: row.doctor_id,
    doctorName: doctor?.fullName || row.doctor_name || '',
    doctorSpecialty: doctor?.specialty || '',
    slotId: row.slot_id,
    slotDate: slot?.slotDate || row.slot_date || '',
    slotTime: slot?.slotTime || row.slot_time || '',
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    patientEmail: row.patient_email || '',
    patientAge: row.patient_age ?? null,
    consultationMode: row.consultation_mode || 'clinic',
    notes: row.notes || '',
    feeInr: Number(row.fee_inr ?? 0),
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentReference: row.payment_reference || '',
    razorpayOrderId: row.razorpay_order_id || '',
    qrToken: row.qr_token || '',
    bookingStatus: row.booking_status || 'confirmed',
    verifiedAt: row.verified_at || null,
    verifiedBy: row.verified_by || '',
    createdAt: row.created_at,
  };
}

export function serializeLabTestRow(row, doctorMap = null) {
  const doctor = row.doctor_id ? doctorMap?.get(row.doctor_id) : null;
  return {
    id: row.id,
    doctorId: row.doctor_id || null,
    doctorName: doctor?.fullName || '',
    name: row.name,
    slug: row.slug,
    category: row.category || 'Diagnostic Test',
    sampleType: row.sample_type || 'Blood Sample',
    priceInr: Number(row.price_inr ?? 0),
    mrpInr: Number(row.mrp_inr ?? row.price_inr ?? 0),
    reportTime: row.report_time || 'Same Day (6-8 hrs)',
    preparation: row.preparation || 'No special preparation required',
    description: row.description || '',
    imageUrl: row.image_url || '/images/products/medical-devices.svg',
    imagePath: row.image_path || '',
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

export function serializeLabSlotRow(row) {
  return {
    id: row.id,
    labTestId: row.lab_test_id,
    doctorId: row.doctor_id || null,
    slotDate: row.slot_date,
    slotTime: row.slot_time,
    isBooked: Boolean(row.is_booked),
    bookedAt: row.booked_at || null,
    createdAt: row.created_at,
  };
}

export function serializeLabBookingRow(row, testMap = null, slotMap = null, doctorMap = null) {
  const test = testMap?.get(row.lab_test_id);
  const slot = slotMap?.get(row.slot_id);
  const doctor = row.doctor_id ? doctorMap?.get(row.doctor_id) : null;
  return {
    id: row.id,
    bookingNumber: row.booking_number,
    labTestId: row.lab_test_id,
    labTestName: test?.name || row.lab_test_name || '',
    sampleType: test?.sampleType || '',
    slotId: row.slot_id,
    slotDate: slot?.slotDate || row.slot_date || '',
    slotTime: slot?.slotTime || row.slot_time || '',
    doctorId: row.doctor_id || null,
    doctorName: doctor?.fullName || '',
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    patientEmail: row.patient_email || '',
    patientAge: row.patient_age ?? null,
    collectionMode: row.collection_mode || 'lab_visit',
    villageName: row.village_name || 'Satanpur',
    addressLine: row.address_line || '',
    distanceKm: Number(row.distance_km ?? 0),
    testFeeInr: Number(row.test_fee_inr ?? 0),
    collectionFeeInr: Number(row.collection_fee_inr ?? 0),
    totalInr: Number(row.total_inr ?? 0),
    notes: row.notes || '',
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentReference: row.payment_reference || '',
    razorpayOrderId: row.razorpay_order_id || '',
    qrToken: row.qr_token || '',
    bookingStatus: row.booking_status || 'confirmed',
    verifiedAt: row.verified_at || null,
    verifiedBy: row.verified_by || '',
    createdAt: row.created_at,
  };
}

export function serializePhysioServiceRow(row, doctorMap = null) {
  const doctor = row.doctor_id ? doctorMap?.get(row.doctor_id) : null;
  return {
    id: row.id,
    doctorId: row.doctor_id || null,
    doctorName: doctor?.fullName || '',
    name: row.name,
    slug: row.slug,
    category: row.category || 'Orthopedic Rehab',
    therapistName: row.therapist_name || 'Certified Physiotherapist',
    sessionDuration: row.session_duration || '45 mins',
    priceInr: Number(row.price_inr ?? 0),
    mrpInr: Number(row.mrp_inr ?? row.price_inr ?? 0),
    preparation: row.preparation || 'Wear comfortable clothing',
    description: row.description || '',
    imageUrl: row.image_url || '/images/products/medical-devices.svg',
    imagePath: row.image_path || '',
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

export function serializePhysioSlotRow(row) {
  return {
    id: row.id,
    physiotherapyServiceId: row.physiotherapy_service_id,
    doctorId: row.doctor_id || null,
    slotDate: row.slot_date,
    slotTime: row.slot_time,
    isBooked: Boolean(row.is_booked),
    bookedAt: row.booked_at || null,
    createdAt: row.created_at,
  };
}

export function serializePhysioBookingRow(row, serviceMap = null, slotMap = null, doctorMap = null) {
  const service = serviceMap?.get(row.physiotherapy_service_id);
  const slot = slotMap?.get(row.slot_id);
  const doctor = row.doctor_id ? doctorMap?.get(row.doctor_id) : null;
  return {
    id: row.id,
    bookingNumber: row.booking_number,
    physiotherapyServiceId: row.physiotherapy_service_id,
    serviceName: service?.name || row.service_name || '',
    therapistName: service?.therapistName || '',
    sessionDuration: service?.sessionDuration || '',
    slotId: row.slot_id,
    slotDate: slot?.slotDate || row.slot_date || '',
    slotTime: slot?.slotTime || row.slot_time || '',
    doctorId: row.doctor_id || null,
    doctorName: doctor?.fullName || '',
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    patientEmail: row.patient_email || '',
    patientAge: row.patient_age ?? null,
    visitMode: row.visit_mode || 'clinic_visit',
    villageName: row.village_name || 'Satanpur',
    addressLine: row.address_line || '',
    distanceKm: Number(row.distance_km ?? 0),
    sessionFeeInr: Number(row.session_fee_inr ?? 0),
    visitFeeInr: Number(row.visit_fee_inr ?? 0),
    totalInr: Number(row.total_inr ?? 0),
    notes: row.notes || '',
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentReference: row.payment_reference || '',
    razorpayOrderId: row.razorpay_order_id || '',
    qrToken: row.qr_token || '',
    bookingStatus: row.booking_status || 'confirmed',
    verifiedAt: row.verified_at || null,
    verifiedBy: row.verified_by || '',
    createdAt: row.created_at,
  };
}

export function serializeVaccinationServiceRow(row, doctorMap = null) {
  const doctor = row.doctor_id ? doctorMap?.get(row.doctor_id) : null;
  return {
    id: row.id,
    doctorId: row.doctor_id || null,
    doctorName: doctor?.fullName || '',
    name: row.name,
    slug: row.slug,
    category: row.category || 'Adult Vaccination',
    ageGroup: row.age_group || 'All Ages',
    doseInfo: row.dose_info || 'Single Dose',
    priceInr: Number(row.price_inr ?? 0),
    mrpInr: Number(row.mrp_inr ?? row.price_inr ?? 0),
    preparation: row.preparation || 'Carry previous immunization card if available',
    description: row.description || '',
    imageUrl: row.image_url || '/images/products/medical-devices.svg',
    imagePath: row.image_path || '',
    isActive: row.is_active !== false,
    createdAt: row.created_at,
  };
}

export function serializeVaccinationSlotRow(row) {
  return {
    id: row.id,
    vaccinationServiceId: row.vaccination_service_id,
    doctorId: row.doctor_id || null,
    slotDate: row.slot_date,
    slotTime: row.slot_time,
    isBooked: Boolean(row.is_booked),
    bookedAt: row.booked_at || null,
    createdAt: row.created_at,
  };
}

export function serializeVaccinationBookingRow(row, serviceMap = null, slotMap = null, doctorMap = null) {
  const service = serviceMap?.get(row.vaccination_service_id);
  const slot = slotMap?.get(row.slot_id);
  const doctor = row.doctor_id ? doctorMap?.get(row.doctor_id) : null;
  return {
    id: row.id,
    bookingNumber: row.booking_number,
    vaccinationServiceId: row.vaccination_service_id,
    serviceName: service?.name || row.service_name || '',
    ageGroup: service?.ageGroup || '',
    doseInfo: service?.doseInfo || '',
    slotId: row.slot_id,
    slotDate: slot?.slotDate || row.slot_date || '',
    slotTime: slot?.slotTime || row.slot_time || '',
    doctorId: row.doctor_id || null,
    doctorName: doctor?.fullName || '',
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    patientEmail: row.patient_email || '',
    patientAge: row.patient_age ?? null,
    visitMode: row.visit_mode || 'clinic_visit',
    villageName: row.village_name || 'Satanpur',
    addressLine: row.address_line || '',
    distanceKm: Number(row.distance_km ?? 0),
    vaccineFeeInr: Number(row.vaccine_fee_inr ?? 0),
    visitFeeInr: Number(row.visit_fee_inr ?? 0),
    totalInr: Number(row.total_inr ?? 0),
    notes: row.notes || '',
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentReference: row.payment_reference || '',
    razorpayOrderId: row.razorpay_order_id || '',
    qrToken: row.qr_token || '',
    bookingStatus: row.booking_status || 'confirmed',
    verifiedAt: row.verified_at || null,
    verifiedBy: row.verified_by || '',
    createdAt: row.created_at,
  };
}

export function serializePrescriptionRow(row) {
  return {
    id: row.id,
    referenceNumber: row.reference_number,
    userId: row.user_id || '',
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    patientEmail: row.patient_email || '',
    fulfillmentType: row.fulfillment_type || 'pickup',
    villageName: row.village_name || 'Satanpur',
    addressLine: row.address_line || '',
    distanceKm: Number(row.distance_km ?? 0),
    notes: row.notes || '',
    imageBucket: row.image_bucket || SUPABASE_PRESCRIPTIONS_BUCKET,
    imagePath: row.image_path || '',
    status: row.status || 'submitted',
    quotedTotalInr:
      row.quoted_total_inr !== null && row.quoted_total_inr !== undefined
        ? Number(row.quoted_total_inr)
        : null,
    adminNotes: row.admin_notes || '',
    reviewedBy: row.reviewed_by || '',
    reviewedAt: row.reviewed_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  };
}

export function serializeDeliveryStaffRow(row) {
  return {
    id: row.id,
    userId: row.user_id || '',
    email: row.email,
    fullName: row.full_name || '',
    phone: row.phone || '',
    role: row.role || 'delivery_partner',
    canScanQr: row.can_scan_qr !== false,
    isActive: row.is_active !== false,
    assignedBy: row.assigned_by || '',
    notes: row.notes || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at || row.created_at,
  };
}

/**
 * Check Supabase `delivery_staff` to determine whether a registered user
 * has Admin-assigned QR verification & delivery privileges.
 */
export async function resolveDeliveryStaffAccess(email, env) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return { canScanQr: false, deliveryRole: '', staffRow: null };
  }

  const cfg = resolveSupabaseConfig(env);
  if (!cfg.hasWriteAccess) {
    return { canScanQr: false, deliveryRole: '', staffRow: null };
  }

  try {
    const rows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `delivery_staff?email=eq.${encodeURIComponent(cleanEmail)}&is_active=eq.true&can_scan_qr=eq.true&limit=1`,
    });
    const staffRow = Array.isArray(rows) ? rows[0] : null;
    if (!staffRow) {
      return { canScanQr: false, deliveryRole: '', staffRow: null };
    }
    return {
      canScanQr: true,
      deliveryRole: staffRow.role || 'delivery_partner',
      staffRow: serializeDeliveryStaffRow(staffRow),
    };
  } catch {
    return { canScanQr: false, deliveryRole: '', staffRow: null };
  }
}
