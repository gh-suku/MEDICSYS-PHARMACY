/**
 * Isolated Admin Portal API routes and URL guard helpers for Cloudflare Workers + D1 + Supabase.
 * Authentication uses isolated Cloudflare D1 `admins` / `admin_sessions` tables (CLI-provisioned only).
 * Catalog management (categories, products, Storage bucket image uploads, orders) writes to Supabase.
 */

import {
  hashAdminSessionToken,
  randomToken,
  verifyPassword,
} from '../lib/crypto.js';
import {
  ensureSchema,
  findAdminByEmail,
  resolveDatabase,
  serializeAdmin,
} from '../lib/db.js';
import {
  ADMIN_SESSION_COOKIE_NAME,
  ADMIN_SESSION_TTL_SECONDS,
  adminErrorResponse,
  adminJsonResponse,
  applyAdminSecurityHeaders,
  buildAdminSessionCookie,
  getClientIp,
  parseCookies,
  parseJsonBody,
  verifySameOriginMutation,
} from '../lib/http.js';
import {
  deleteImageFromSupabaseBucket,
  isMissingRelationError,
  resolveSupabaseConfig,
  serializeCategoryRow,
  serializeProductRow,
  SUPABASE_CATALOG_BUCKET,
  supabaseRestRequest,
  uploadImageToSupabaseBucket,
} from '../lib/supabase.js';
import { verifyTurnstileToken } from '../lib/turnstile.js';
import { isValidEmail, normalizeEmail } from '../lib/validation.js';

const ADMIN_MAX_FAILED_ATTEMPTS = 5;
const ADMIN_LOCKOUT_MS = 15 * 60 * 1000;
const LAST_SEEN_TOUCH_INTERVAL_MS = 60 * 1000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Precomputed dummy PBKDF2 hash so unknown-admin logins take comparable CPU time.
const DUMMY_PASSWORD_HASH =
  'pbkdf2_sha256$100000$000102030405060708090a0b0c0d0e0f$101112131415161718191a1b1c1d1e1f202122232425262728292a2b2c2d2e2f';

function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function parseBooleanInput(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return true;
    if (lower === 'false' || lower === '0' || lower === 'no' || lower === '') return false;
  }
  return fallback;
}

function isSafeImageUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.startsWith('/images/') || /^https:\/\/[^\s]+$/i.test(trimmed);
}

async function parseMultipartOrJson(request) {
  const contentType = String(request.headers.get('Content-Type') || '').toLowerCase();
  if (contentType.includes('multipart/form-data')) {
    try {
      const form = await request.formData();
      const fields = {};
      let imageFile = null;
      for (const [key, val] of form.entries()) {
        if (val && typeof val === 'object' && typeof val.arrayBuffer === 'function') {
          if (key === 'imageFile' || key === 'image') {
            imageFile = val;
          }
        } else {
          fields[key] = typeof val === 'string' ? val : String(val);
        }
      }
      return { ok: true, fields, imageFile };
    } catch {
      return { ok: false, status: 400, error: 'Unable to parse multipart form upload.' };
    }
  }

  const parsed = await parseJsonBody(request, 64 * 1024);
  if (!parsed.ok) return parsed;
  return { ok: true, fields: parsed.data, imageFile: null };
}

function requireSupabaseWriteAccess(env) {
  const cfg = resolveSupabaseConfig(env);
  if (!cfg.url) {
    return {
      ok: false,
      response: adminErrorResponse(
        'Supabase URL (supabase_url) is not configured in environment variables.',
        503
      ),
    };
  }
  if (!cfg.hasWriteAccess) {
    const message = cfg.invalidSecretKey
      ? 'SUPABASE_SECRET_KEY is currently set to a publishable/anon key instead of a server secret key. Replace it in .env (and Worker secrets) with your Supabase Secret key ("sb_secret_..." or legacy "service_role" JWT) from Project Settings -> API Keys.'
      : 'Supabase server secret key is missing. Add SUPABASE_SECRET_KEY="sb_secret_..." to .env (and Worker secrets) so the Admin API can securely write to Supabase tables and the medicsys-catalog Storage bucket.';
    return {
      ok: false,
      response: adminErrorResponse(message, 503),
    };
  }
  return { ok: true, cfg };
}

/**
 * Look up and validate the active admin session from `medicsys_admin_session`.
 */
export async function getActiveAdminSession(request, db, env) {
  const cookies = parseCookies(request);
  const rawToken = cookies[ADMIN_SESSION_COOKIE_NAME];
  if (!rawToken) {
    return { session: null, staleCookie: false };
  }

  const tokenHash = await hashAdminSessionToken(rawToken, env);
  const row = await db
    .prepare(
      `SELECT
         s.id AS session_id,
         s.expires_at AS session_expires_at,
         s.last_seen_at AS session_last_seen_at,
         a.id,
         a.full_name,
         a.email,
         a.role,
         a.is_active,
         a.last_login_at,
         a.created_at
       FROM admin_sessions s
       INNER JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?
       LIMIT 1`
    )
    .bind(tokenHash)
    .first();

  if (!row) {
    return { session: null, staleCookie: true };
  }

  if (Date.parse(row.session_expires_at) <= Date.now()) {
    await db.prepare('DELETE FROM admin_sessions WHERE id = ?').bind(row.session_id).run();
    return { session: null, staleCookie: true };
  }

  if (!row.is_active) {
    await db.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').bind(row.id).run();
    return { session: null, staleCookie: true };
  }

  const lastSeenMs = Date.parse(row.session_last_seen_at || '');
  if (!Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs > LAST_SEEN_TOUCH_INTERVAL_MS) {
    await db
      .prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?')
      .bind(new Date().toISOString(), row.session_id)
      .run();
  }

  return {
    session: {
      sessionId: row.session_id,
      admin: row,
    },
    staleCookie: false,
  };
}

async function handleAdminLogin(request, db, env) {
  const originCheck = verifySameOriginMutation(request);
  if (!originCheck.ok) {
    return adminErrorResponse(originCheck.error, 403);
  }

  const parsed = await parseJsonBody(request);
  if (!parsed.ok) {
    return adminErrorResponse(parsed.error, parsed.status);
  }

  const { email, password, turnstileToken } = parsed.data;

  const turnstile = await verifyTurnstileToken({
    token: turnstileToken,
    request,
    env,
    expectedAction: 'admin_login',
  });
  if (!turnstile.ok) {
    return adminErrorResponse(turnstile.error, turnstile.status, { codes: turnstile.codes });
  }

  const cleanEmail = normalizeEmail(email);
  if (!isValidEmail(cleanEmail) || typeof password !== 'string' || password.length === 0) {
    return adminErrorResponse('Please enter a valid admin email and password.', 400);
  }

  const admin = await findAdminByEmail(db, cleanEmail);

  if (admin && admin.is_active && admin.locked_until) {
    const lockedUntilMs = Date.parse(admin.locked_until);
    if (Number.isFinite(lockedUntilMs) && lockedUntilMs > Date.now()) {
      await verifyPassword(password, DUMMY_PASSWORD_HASH);
      const retryMinutes = Math.max(1, Math.ceil((lockedUntilMs - Date.now()) / 60000));
      return adminErrorResponse(
        `Too many failed admin sign-in attempts. Try again in ${retryMinutes} minute${
          retryMinutes === 1 ? '' : 's'
        }.`,
        429
      );
    }
  }

  const passwordValid = await verifyPassword(
    password,
    admin?.password_hash || DUMMY_PASSWORD_HASH
  );

  if (!admin || !admin.is_active || !passwordValid) {
    if (admin && admin.is_active && !passwordValid) {
      const nextAttempts = (Number(admin.failed_login_attempts) || 0) + 1;
      const nowIso = new Date().toISOString();

      if (nextAttempts >= ADMIN_MAX_FAILED_ATTEMPTS) {
        const lockedUntil = new Date(Date.now() + ADMIN_LOCKOUT_MS).toISOString();
        await db
          .prepare(
            `UPDATE admins
             SET failed_login_attempts = ?, locked_until = ?, updated_at = ?
             WHERE id = ?`
          )
          .bind(nextAttempts, lockedUntil, nowIso, admin.id)
          .run();

        return adminErrorResponse(
          'Too many failed admin sign-in attempts. Access is temporarily locked for 15 minutes.',
          429
        );
      }

      await db
        .prepare(
          `UPDATE admins
           SET failed_login_attempts = ?, locked_until = NULL, updated_at = ?
           WHERE id = ?`
        )
        .bind(nextAttempts, nowIso, admin.id)
        .run();
    }

    return adminErrorResponse('Invalid admin email or password.', 401);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + ADMIN_SESSION_TTL_SECONDS * 1000).toISOString();
  const rawToken = randomToken(32);
  const tokenHash = await hashAdminSessionToken(rawToken, env);
  const sessionId = crypto.randomUUID();
  const ipAddress = getClientIp(request).slice(0, 64);
  const userAgent = String(request.headers.get('User-Agent') || '').slice(0, 200);

  await db
    .prepare(
      `UPDATE admins
       SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(nowIso, nowIso, admin.id)
    .run();

  await db
    .prepare(
      `INSERT INTO admin_sessions (
         id, admin_id, token_hash, ip_address, user_agent, expires_at, created_at, last_seen_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(sessionId, admin.id, tokenHash, ipAddress, userAgent, expiresAt, nowIso, nowIso)
    .run();

  const cookie = buildAdminSessionCookie(rawToken, { request });
  return adminJsonResponse(
    {
      ok: true,
      admin: serializeAdmin({ ...admin, last_login_at: nowIso }),
    },
    200,
    { 'Set-Cookie': cookie }
  );
}

async function handleAdminLogout(request, db, env) {
  const originCheck = verifySameOriginMutation(request);
  if (!originCheck.ok) {
    return adminErrorResponse(originCheck.error, 403);
  }

  const cookies = parseCookies(request);
  const rawToken = cookies[ADMIN_SESSION_COOKIE_NAME];
  if (rawToken) {
    const tokenHash = await hashAdminSessionToken(rawToken, env);
    await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(tokenHash).run();
  }

  const clearCookie = buildAdminSessionCookie('', { request, clear: true });
  return adminJsonResponse({ ok: true }, 200, { 'Set-Cookie': clearCookie });
}

async function handleAdminOverview(env, session) {
  const cfg = resolveSupabaseConfig(env);
  let categories = [];
  let products = [];
  let orders = [];
  let tablesReady = false;
  let supabaseError = '';

  if (cfg.hasReadAccess) {
    try {
      const [catRows, prodRows] = await Promise.all([
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: 'categories?select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active,created_at&order=display_order.asc,created_at.asc',
        }),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: 'products?select=id,category_id,name,slug,sku,brand,dosage_form,pack_size,price,mrp,stock_count,requires_prescription,image_url,image_path,description,is_active,created_at&order=created_at.desc',
        }),
      ]);

      tablesReady = true;
      categories = (Array.isArray(catRows) ? catRows : []).map(serializeCategoryRow);
      const catMap = new Map(categories.map((c) => [c.id, c]));
      products = (Array.isArray(prodRows) ? prodRows : []).map((row) =>
        serializeProductRow(row, catMap)
      );

      if (cfg.hasWriteAccess) {
        try {
          const orderRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.secretKey,
            path: 'orders?select=id,order_number,customer_name,customer_phone,fulfillment_type,payment_method,payment_status,payment_reference,village_name,address_line,distance_km,subtotal_inr,delivery_fee_inr,total_inr,order_status,created_at&order=created_at.desc&limit=30',
          });
          orders = Array.isArray(orderRows) ? orderRows : [];
        } catch (orderErr) {
          if (!isMissingRelationError(orderErr)) {
            supabaseError = orderErr.message;
          }
        }
      }
    } catch (err) {
      tablesReady = !isMissingRelationError(err);
      supabaseError = err.message;
    }
  }

  if (!supabaseError && cfg.invalidSecretKey) {
    supabaseError =
      'SUPABASE_SECRET_KEY is set to a publishable/anon key instead of a server secret key (sb_secret_... or service_role JWT).';
  }

  return adminJsonResponse({
    ok: true,
    admin: serializeAdmin(session.admin),
    supabase: {
      urlConfigured: Boolean(cfg.url),
      hasReadAccess: cfg.hasReadAccess,
      hasWriteAccess: cfg.hasWriteAccess,
      tablesReady,
      bucketName: SUPABASE_CATALOG_BUCKET,
      error: supabaseError,
    },
    categories,
    products,
    orders,
    security: {
      turnstileProtected: Boolean(env?.TURNSTILE_SECRET_KEY),
      isolatedAdminSession: true,
      cliProvisionedOnly: true,
    },
  });
}

async function handleAdminCreateCategory(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const { fields, imageFile } = parsed;
  const cleanName =
    typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
  if (cleanName.length < 2 || cleanName.length > 80) {
    return adminErrorResponse('Category name must be between 2 and 80 characters.', 400);
  }

  const cleanSlug = slugify(fields.slug || cleanName);
  if (!cleanSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
    return adminErrorResponse(
      'Category slug must contain lowercase letters, numbers, or hyphens.',
      400
    );
  }

  const cleanBadge =
    typeof fields.badge === 'string' && fields.badge.trim()
      ? fields.badge.trim().slice(0, 40)
      : 'Essential Care';
  const cleanSubtitle =
    typeof fields.subtitle === 'string' ? fields.subtitle.trim().slice(0, 120) : '';
  const cleanDescription =
    typeof fields.description === 'string' ? fields.description.trim().slice(0, 400) : '';
  const parsedOrder = Number.parseInt(String(fields.displayOrder ?? 10), 10);
  const safeOrder =
    Number.isFinite(parsedOrder) && parsedOrder >= 0 ? Math.min(parsedOrder, 9999) : 10;
  const isActive = parseBooleanInput(fields.isActive, true);

  let imageUrl = isSafeImageUrl(fields.imageUrl)
    ? fields.imageUrl.trim()
    : '/images/products/tablets-capsules.svg';
  let imagePath = '';

  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'categories',
        slugHint: cleanSlug,
        file: imageFile,
      });
      imageUrl = uploaded.publicUrl;
      imagePath = uploaded.objectPath;
    } catch (err) {
      return adminErrorResponse(err.message, err.status || 502);
    }
  }

  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'categories',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        name: cleanName,
        slug: cleanSlug,
        badge: cleanBadge,
        subtitle: cleanSubtitle,
        description: cleanDescription,
        image_url: imageUrl,
        image_path: imagePath,
        display_order: safeOrder,
        is_active: isActive,
      },
    });
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    return adminJsonResponse(
      {
        ok: true,
        category: serializeCategoryRow(row),
      },
      201
    );
  } catch (err) {
    if (imagePath) {
      await deleteImageFromSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        objectPath: imagePath,
      });
    }
    const status = err.code === '23505' ? 409 : err.status || 502;
    return adminErrorResponse(
      err.code === '23505'
        ? `A category with slug "${cleanSlug}" already exists in Supabase.`
        : err.message,
      status
    );
  }
}

async function handleAdminDeleteCategory(categoryId, env) {
  if (!UUID_REGEX.test(categoryId)) {
    return adminErrorResponse('Invalid category ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  let existing;
  try {
    const rows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `categories?id=eq.${encodeURIComponent(categoryId)}&select=id,image_path&limit=1`,
    });
    existing = Array.isArray(rows) ? rows[0] : null;
  } catch (err) {
    return adminErrorResponse(err.message, err.status || 502);
  }

  if (!existing) {
    return adminErrorResponse('Category not found in Supabase.', 404);
  }

  try {
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `categories?id=eq.${encodeURIComponent(categoryId)}`,
      method: 'DELETE',
    });
  } catch (err) {
    if (err.code === '23503') {
      return adminErrorResponse(
        'Cannot delete this category while products are still assigned to it. Delete or move its products first.',
        409
      );
    }
    return adminErrorResponse(err.message, err.status || 502);
  }

  if (existing.image_path) {
    await deleteImageFromSupabaseBucket({
      url: cfg.url,
      secretKey: cfg.secretKey,
      objectPath: existing.image_path,
    });
  }

  return adminJsonResponse({ ok: true, deletedId: categoryId });
}

async function handleAdminCreateProduct(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const { fields, imageFile } = parsed;

  const cleanName =
    typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
  if (cleanName.length < 2 || cleanName.length > 120) {
    return adminErrorResponse('Product name must be between 2 and 120 characters.', 400);
  }

  const categoryId = typeof fields.categoryId === 'string' ? fields.categoryId.trim() : '';
  if (!UUID_REGEX.test(categoryId)) {
    return adminErrorResponse('Please select a valid Supabase category.', 400);
  }

  const numericPrice = Number(fields.price);
  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    return adminErrorResponse('Product price must be a positive number.', 400);
  }

  const numericMrp =
    fields.mrp !== undefined && fields.mrp !== '' && fields.mrp !== null
      ? Number(fields.mrp)
      : numericPrice;
  if (!Number.isFinite(numericMrp) || numericMrp < numericPrice) {
    return adminErrorResponse('MRP must be greater than or equal to the selling price.', 400);
  }

  const stockCount = Number.parseInt(String(fields.stockCount ?? 25), 10);
  if (!Number.isInteger(stockCount) || stockCount < 0) {
    return adminErrorResponse('Stock quantity must be 0 or greater.', 400);
  }

  const baseSlug = slugify(fields.slug || cleanName) || 'product';
  const cleanSlug = `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`;
  const cleanSku =
    typeof fields.sku === 'string' && fields.sku.trim()
      ? fields.sku.trim().toUpperCase().slice(0, 40)
      : `MED-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

  let imageUrl = isSafeImageUrl(fields.imageUrl) ? fields.imageUrl.trim() : '';
  let imagePath = '';

  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'products',
        slugHint: baseSlug,
        file: imageFile,
      });
      imageUrl = uploaded.publicUrl;
      imagePath = uploaded.objectPath;
    } catch (err) {
      return adminErrorResponse(err.message, err.status || 502);
    }
  } else if (!imageUrl) {
    return adminErrorResponse(
      'Please upload a product image file to store in the Supabase bucket.',
      400
    );
  }

  try {
    const catRows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `categories?id=eq.${encodeURIComponent(categoryId)}&select=id,name,slug,image_url&limit=1`,
    });
    const categoryRow = Array.isArray(catRows) ? catRows[0] : null;
    if (!categoryRow) {
      throw Object.assign(new Error('Selected category does not exist in Supabase.'), { status: 400 });
    }

    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'products',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        category_id: categoryId,
        name: cleanName,
        slug: cleanSlug,
        sku: cleanSku,
        brand:
          typeof fields.brand === 'string' && fields.brand.trim()
            ? fields.brand.trim().slice(0, 80)
            : 'Medicsys Care',
        dosage_form:
          typeof fields.dosageForm === 'string' && fields.dosageForm.trim()
            ? fields.dosageForm.trim().slice(0, 40)
            : 'Tablet',
        pack_size: typeof fields.packSize === 'string' ? fields.packSize.trim().slice(0, 40) : '',
        price: Number(numericPrice.toFixed(2)),
        mrp: Number(numericMrp.toFixed(2)),
        stock_count: stockCount,
        requires_prescription: parseBooleanInput(fields.requiresPrescription, false),
        image_url: imageUrl,
        image_path: imagePath,
        description:
          typeof fields.description === 'string' ? fields.description.trim().slice(0, 500) : '',
        is_active: parseBooleanInput(fields.isActive, true),
      },
    });

    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    const categoryMap = new Map([[categoryRow.id, serializeCategoryRow(categoryRow)]]);

    return adminJsonResponse(
      {
        ok: true,
        product: serializeProductRow(row, categoryMap),
      },
      201
    );
  } catch (err) {
    if (imagePath) {
      await deleteImageFromSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        objectPath: imagePath,
      });
    }
    const status = err.code === '23505' ? 409 : err.status || 502;
    return adminErrorResponse(
      err.code === '23505' ? 'A product with that SKU or slug already exists.' : err.message,
      status
    );
  }
}

async function handleAdminDeleteProduct(productId, env) {
  if (!UUID_REGEX.test(productId)) {
    return adminErrorResponse('Invalid product ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  let existing;
  try {
    const rows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `products?id=eq.${encodeURIComponent(productId)}&select=id,image_path&limit=1`,
    });
    existing = Array.isArray(rows) ? rows[0] : null;
  } catch (err) {
    return adminErrorResponse(err.message, err.status || 502);
  }

  if (!existing) {
    return adminErrorResponse('Product not found in Supabase.', 404);
  }

  try {
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `products?id=eq.${encodeURIComponent(productId)}`,
      method: 'DELETE',
    });
  } catch (err) {
    return adminErrorResponse(err.message, err.status || 502);
  }

  if (existing.image_path) {
    await deleteImageFromSupabaseBucket({
      url: cfg.url,
      secretKey: cfg.secretKey,
      objectPath: existing.image_path,
    });
  }

  return adminJsonResponse({ ok: true, deletedId: productId });
}

/**
 * Dispatch `/api/admin/*` API requests with strict session, Turnstile, and CSRF protections.
 */
export async function handleAdminApiRequest(request, env) {
  const url = new URL(request.url);
  const { pathname } = url;
  const method = request.method.toUpperCase();

  if (pathname === '/api/admin/config' && method === 'GET') {
    const siteKey = String(
      env?.VITE_TURNSTILE_SITE_KEY || env?.TURNSTILE_SITE_KEY || ''
    ).trim();
    return adminJsonResponse({
      ok: true,
      turnstileSiteKey: siteKey,
    });
  }

  const dbResolved = resolveDatabase(env);
  if (!dbResolved.ok) {
    const headers = new Headers(dbResolved.response.headers);
    applyAdminSecurityHeaders(headers);
    return new Response(dbResolved.response.body, {
      status: dbResolved.response.status,
      headers,
    });
  }

  const db = dbResolved.db;
  await ensureSchema(db);

  if (pathname === '/api/admin/me' && method === 'GET') {
    const { session, staleCookie } = await getActiveAdminSession(request, db, env);
    const extraHeaders = staleCookie
      ? { 'Set-Cookie': buildAdminSessionCookie('', { request, clear: true }) }
      : {};
    if (!session) {
      return adminJsonResponse({ ok: true, authenticated: false, admin: null }, 200, extraHeaders);
    }
    return adminJsonResponse({
      ok: true,
      authenticated: true,
      admin: serializeAdmin(session.admin),
    });
  }

  if (pathname === '/api/admin/login' && method === 'POST') {
    return handleAdminLogin(request, db, env);
  }

  if (pathname === '/api/admin/logout' && method === 'POST') {
    return handleAdminLogout(request, db, env);
  }

  // Every other `/api/admin/*` route is strictly authenticated — fail closed with 401
  // before revealing whether any endpoint path exists.
  const { session, staleCookie } = await getActiveAdminSession(request, db, env);
  if (!session) {
    const extraHeaders = staleCookie
      ? { 'Set-Cookie': buildAdminSessionCookie('', { request, clear: true }) }
      : {};
    return adminErrorResponse('Admin authentication required.', 401, {}, extraHeaders);
  }

  if (method !== 'GET' && method !== 'HEAD') {
    const originCheck = verifySameOriginMutation(request);
    if (!originCheck.ok) {
      return adminErrorResponse(originCheck.error, 403);
    }
  }

  if (pathname === '/api/admin/overview' && method === 'GET') {
    return handleAdminOverview(env, session);
  }

  if (pathname === '/api/admin/categories' && method === 'POST') {
    return handleAdminCreateCategory(request, env);
  }

  if (pathname.startsWith('/api/admin/categories/') && method === 'DELETE') {
    const categoryId = pathname.slice('/api/admin/categories/'.length);
    return handleAdminDeleteCategory(categoryId, env);
  }

  if (pathname === '/api/admin/products' && method === 'POST') {
    return handleAdminCreateProduct(request, env);
  }

  if (pathname.startsWith('/api/admin/products/') && method === 'DELETE') {
    const productId = pathname.slice('/api/admin/products/'.length);
    return handleAdminDeleteProduct(productId, env);
  }

  return adminErrorResponse('Admin API endpoint not found.', 404);
}

/**
 * Edge URL security guard for `/admin` and `/admin/*` page routes.
 */
export async function handleAdminPageRequest(request, env) {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  if (method !== 'GET' && method !== 'HEAD') {
    return adminErrorResponse('Method not allowed on admin route.', 405);
  }

  const normalizedPath =
    url.pathname.length > 1 && url.pathname.endsWith('/')
      ? url.pathname.slice(0, -1)
      : url.pathname;

  const dbResolved = resolveDatabase(env);
  let session = null;
  let staleCookie = false;

  if (dbResolved.ok) {
    await ensureSchema(dbResolved.db);
    const lookup = await getActiveAdminSession(request, dbResolved.db, env);
    session = lookup.session;
    staleCookie = lookup.staleCookie;
  }

  const buildRedirect = (targetPath) => {
    const headers = new Headers();
    headers.set('Location', targetPath);
    applyAdminSecurityHeaders(headers);
    if (staleCookie) {
      headers.set('Set-Cookie', buildAdminSessionCookie('', { request, clear: true }));
    }
    return new Response(null, { status: 302, headers });
  };

  if (!session) {
    if (normalizedPath !== '/admin/login' || url.pathname !== '/admin/login') {
      return buildRedirect('/admin/login');
    }
  } else if (normalizedPath === '/admin/login') {
    return buildRedirect('/admin');
  } else if (url.pathname !== normalizedPath) {
    return buildRedirect(normalizedPath);
  }

  if (env?.ASSETS?.fetch) {
    let assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status === 404) {
      const spaUrl = new URL('/index.html', request.url);
      assetResponse = await env.ASSETS.fetch(
        new Request(spaUrl.toString(), {
          method: 'GET',
          headers: request.headers,
        })
      );
    }
    const headers = new Headers(assetResponse.headers);
    applyAdminSecurityHeaders(headers);
    if (staleCookie && !session) {
      headers.set('Set-Cookie', buildAdminSessionCookie('', { request, clear: true }));
    }
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers,
    });
  }

  const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8' });
  applyAdminSecurityHeaders(headers);
  if (staleCookie && !session) {
    headers.set('Set-Cookie', buildAdminSessionCookie('', { request, clear: true }));
  }
  return new Response('<!doctype html><html><body>Medicsys Admin Portal</body></html>', {
    status: 200,
    headers,
  });
}
