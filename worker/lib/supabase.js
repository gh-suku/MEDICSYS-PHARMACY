/**
 * Zero-dependency Supabase PostgREST + Storage Bucket HTTP client for Cloudflare Workers.
 * Handles both modern opaque keys (`sb_publishable_...`, `sb_secret_...`) via `apikey`
 * and legacy JWT keys (`anon`, `service_role`) via `apikey` + `Authorization: Bearer`.
 */

export const SUPABASE_CATALOG_BUCKET = 'medicsys-catalog';
export const MAX_CATALOG_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
};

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
  if (!ext) {
    const err = new Error('Only JPEG, PNG, WebP, or SVG images are allowed.');
    err.status = 400;
    throw err;
  }

  const cleanFolder = folder === 'categories' ? 'categories' : 'products';
  const safeSlug = String(slugHint || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item';

  const objectPath = `${cleanFolder}/${crypto.randomUUID()}-${safeSlug}.${ext}`;
  const encodedPath = encodeObjectPath(objectPath);
  const uploadUrl = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
  let fileBytes = await file.arrayBuffer();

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
    objectPath,
    publicUrl,
  };
}

/**
 * Remove an object from Supabase Storage bucket (used for cleanup on delete or rollback).
 */
export async function deleteImageFromSupabaseBucket({
  url,
  secretKey,
  bucket = SUPABASE_CATALOG_BUCKET,
  objectPath,
}) {
  if (!url || !secretKey || !objectPath) return;
  const encodedPath = encodeObjectPath(objectPath);
  const deleteUrl = `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
  try {
    await fetch(deleteUrl, {
      method: 'DELETE',
      headers: buildSupabaseHeaders(secretKey),
    });
  } catch {
    // Best-effort cleanup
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
