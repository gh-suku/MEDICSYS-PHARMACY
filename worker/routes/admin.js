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
  recordSecurityAuditLog,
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
  buildQrScanUrl,
  createQrVerificationToken,
  resolvePublicOrigin,
} from '../lib/qr.js';
import { handleAdminDeepDiagnostics } from './health.js';
import {
  handleAdminCountsOverview,
  handleAdminPaginatedList,
  handleAdminPickerOptions,
} from './adminPaged.js';
import {
  invalidateCatalogCaches,
  invalidateServicesCaches,
} from '../lib/queryCache.js';
import {
  buildPrivateImageHeaders,
  deleteImageFromSupabaseBucket,
  extractCatalogObjectPathFromUrl,
  fetchObjectFromSupabaseBucket,
  isMissingColumnError,
  isMissingRelationError,
  resolveSupabaseConfig,
  serializeCategoryRow,
  serializeDeliveryStaffRow,
  serializeDoctorBookingRow,
  serializeDoctorRow,
  serializeDoctorSlotRow,
  serializeLabBookingRow,
  serializeLabSlotRow,
  serializeLabTestRow,
  serializePhysioBookingRow,
  serializePhysioServiceRow,
  serializePhysioSlotRow,
  serializePrescriptionRow,
  serializeProductRow,
  serializeVaccinationBookingRow,
  serializeVaccinationServiceRow,
  serializeVaccinationSlotRow,
  SUPABASE_CATALOG_BUCKET,
  SUPABASE_PRESCRIPTIONS_BUCKET,
  supabaseRestRequest,
  uploadImageToSupabaseBucket,
} from '../lib/supabase.js';
import { verifyTurnstileToken } from '../lib/turnstile.js';
import { isValidEmail, normalizeEmail, normalizeFullName, normalizePhone } from '../lib/validation.js';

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

  const nowMs = Date.now();
  const lastSeenMs = Date.parse(row.session_last_seen_at || '');
  const adminIdleExpired =
    Number.isFinite(lastSeenMs) && nowMs - lastSeenMs > 4 * 60 * 60 * 1000;

  if (Date.parse(row.session_expires_at) <= nowMs || adminIdleExpired) {
    await db.prepare('DELETE FROM admin_sessions WHERE id = ?').bind(row.session_id).run();
    return { session: null, staleCookie: true };
  }

  if (!row.is_active) {
    await db.prepare('DELETE FROM admin_sessions WHERE admin_id = ?').bind(row.id).run();
    return { session: null, staleCookie: true };
  }

  if (!Number.isFinite(lastSeenMs) || nowMs - lastSeenMs > LAST_SEEN_TOUCH_INTERVAL_MS) {
    await db
      .prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?')
      .bind(new Date(nowMs).toISOString(), row.session_id)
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

        await recordSecurityAuditLog(db, {
          actorType: 'admin',
          actorId: admin.id,
          actorEmail: admin.email,
          action: 'admin_login_locked',
          ipAddress: getClientIp(request),
        });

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

    await recordSecurityAuditLog(db, {
      actorType: 'admin',
      actorId: admin?.id || '',
      actorEmail: cleanEmail,
      action: 'admin_login_failed',
      ipAddress: getClientIp(request),
    });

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

  await recordSecurityAuditLog(db, {
    actorType: 'admin',
    actorId: admin.id,
    actorEmail: admin.email,
    action: 'admin_login_success',
    ipAddress,
  });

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

  const { session } = await getActiveAdminSession(request, db, env);
  const cookies = parseCookies(request);
  const rawToken = cookies[ADMIN_SESSION_COOKIE_NAME];
  if (rawToken) {
    const tokenHash = await hashAdminSessionToken(rawToken, env);
    await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(tokenHash).run();
  }

  if (session) {
    await recordSecurityAuditLog(db, {
      actorType: 'admin',
      actorId: session.admin.id,
      actorEmail: session.admin.email,
      action: 'admin_logout',
      ipAddress: getClientIp(request),
    });
  }

  const clearCookie = buildAdminSessionCookie('', { request, clear: true });
  return adminJsonResponse({ ok: true }, 200, { 'Set-Cookie': clearCookie });
}

async function attachOrderQrPasses(row, origin, env) {
  if (!row) return row;
  const { qr_token: _omitQrToken, ...safeRow } = row;
  if (
    safeRow.fulfillment_type !== 'delivery' ||
    !safeRow.order_number ||
    safeRow.order_status === 'completed' ||
    safeRow.order_status === 'cancelled'
  ) {
    return safeRow;
  }
  const dispatchQrToken = await createQrVerificationToken({
    kind: 'order',
    refNumber: safeRow.order_number,
    customerName: safeRow.customer_name,
    stage: 'dispatch',
    env,
  });

  return {
    ...safeRow,
    dispatch_qr_token: dispatchQrToken,
    dispatch_qr_url: buildQrScanUrl({
      origin,
      kind: 'order',
      refNumber: safeRow.order_number,
      customerName: safeRow.customer_name,
      token: dispatchQrToken,
      stage: 'dispatch',
    }),
  };
}

async function handleAdminOverview(env, session, db, request = null) {
  const origin = resolvePublicOrigin(request);
  const cfg = resolveSupabaseConfig(env);
  let categories = [];
  let products = [];
  let orders = [];
  let doctors = [];
  let doctorSlots = [];
  let doctorBookings = [];
  let labTests = [];
  let labSlots = [];
  let labBookings = [];
  let physiotherapyServices = [];
  let physiotherapySlots = [];
  let physiotherapyBookings = [];
  let vaccinationServices = [];
  let vaccinationSlots = [];
  let vaccinationBookings = [];
  let prescriptions = [];
  let deliveryStaff = [];
  let registeredUsers = [];
  let tablesReady = false;
  let servicesTablesReady = false;
  let physiotherapyTablesReady = false;
  let vaccinationTablesReady = false;
  let prescriptionsTablesReady = false;
  let deliveryStaffTablesReady = false;
  let supabaseError = '';

  if (db) {
    try {
      const userRes = await db
        .prepare(
          `SELECT id, full_name, email, phone, email_verified, created_at
           FROM users
           ORDER BY created_at DESC
           LIMIT 50`
        )
        .all();
      registeredUsers = (Array.isArray(userRes?.results) ? userRes.results : []).map((u) => ({
        id: u.id,
        fullName: u.full_name,
        email: u.email,
        phone: u.phone,
        emailVerified: Boolean(u.email_verified),
        createdAt: u.created_at,
      }));
    } catch {
      registeredUsers = [];
    }
  }

  if (cfg.hasReadAccess) {
    try {
      const [catRows, prodRows] = await Promise.all([
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: 'categories?select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active,created_at&order=display_order.asc,created_at.asc&limit=50',
        }),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.readKey,
          path: 'products?select=id,category_id,name,slug,sku,brand,dosage_form,pack_size,price,mrp,stock_count,requires_prescription,image_url,image_path,description,is_active,created_at&order=created_at.desc&limit=50',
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
            path: 'orders?select=id,order_number,customer_name,customer_phone,fulfillment_type,payment_method,payment_status,payment_reference,village_name,address_line,distance_km,subtotal_inr,delivery_fee_inr,total_inr,order_status,assigned_delivery_email,assigned_delivery_name,delivery_verified_at,delivery_verified_by,created_at&order=created_at.desc&limit=50',
          });
          orders = Array.isArray(orderRows) ? orderRows : [];
        } catch (orderErr) {
          if (isMissingColumnError(orderErr)) {
            const fallbackOrderRows = await supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.secretKey,
              path: 'orders?select=id,order_number,customer_name,customer_phone,fulfillment_type,payment_method,payment_status,payment_reference,village_name,address_line,distance_km,subtotal_inr,delivery_fee_inr,total_inr,order_status,created_at&order=created_at.desc&limit=50',
            }).catch(() => []);
            orders = Array.isArray(fallbackOrderRows) ? fallbackOrderRows : [];
          } else if (!isMissingRelationError(orderErr)) {
            supabaseError = orderErr.message;
          }
        }
      }

      // Fetch Doctor Consultancy & Lab Tests tables independently (do not break catalog if pending SQL run)
      try {
        const [docRows, docSlotRows, testRows, testSlotRows] = await Promise.all([
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'doctors?select=id,full_name,slug,specialty,qualification,experience_years,consultation_fee_inr,service_scope,bio,image_url,image_path,is_active,created_at&order=created_at.desc&limit=50',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'doctor_slots?select=id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&order=slot_date.asc,slot_time.asc&limit=50',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'lab_tests?select=id,doctor_id,name,slug,category,sample_type,price_inr,mrp_inr,report_time,preparation,description,image_url,image_path,is_active,created_at&order=created_at.desc&limit=50',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'lab_test_slots?select=id,lab_test_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&order=slot_date.asc,slot_time.asc&limit=50',
          }),
        ]);
        servicesTablesReady = true;
        doctors = (Array.isArray(docRows) ? docRows : []).map(serializeDoctorRow);
        const doctorMap = new Map(doctors.map((d) => [d.id, d]));
        doctorSlots = (Array.isArray(docSlotRows) ? docSlotRows : []).map(serializeDoctorSlotRow);
        const docSlotMap = new Map(doctorSlots.map((s) => [s.id, s]));

        labTests = (Array.isArray(testRows) ? testRows : []).map((row) =>
          serializeLabTestRow(row, doctorMap)
        );
        const testMap = new Map(labTests.map((t) => [t.id, t]));
        labSlots = (Array.isArray(testSlotRows) ? testSlotRows : []).map(serializeLabSlotRow);
        const labSlotMap = new Map(labSlots.map((s) => [s.id, s]));

        if (cfg.hasWriteAccess) {
          const [docBookRows, labBookRows] = await Promise.all([
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.secretKey,
              path: 'doctor_bookings?select=id,booking_number,doctor_id,slot_id,patient_name,patient_phone,patient_email,patient_age,consultation_mode,notes,fee_inr,payment_method,payment_status,payment_reference,booking_status,verified_at,created_at&order=created_at.desc&limit=50',
            }).catch(() => []),
            supabaseRestRequest({
              url: cfg.url,
              apiKey: cfg.secretKey,
              path: 'lab_test_bookings?select=id,booking_number,lab_test_id,slot_id,doctor_id,patient_name,patient_phone,patient_email,patient_age,collection_mode,address_line,distance_km,test_fee_inr,collection_fee_inr,total_inr,notes,payment_method,payment_status,payment_reference,booking_status,verified_at,created_at&order=created_at.desc&limit=50',
            }).catch(() => []),
          ]);
          doctorBookings = (Array.isArray(docBookRows) ? docBookRows : []).map((row) =>
            serializeDoctorBookingRow(row, doctorMap, docSlotMap)
          );
          labBookings = (Array.isArray(labBookRows) ? labBookRows : []).map((row) =>
            serializeLabBookingRow(row, testMap, labSlotMap, doctorMap)
          );
        }
      } catch {
        servicesTablesReady = false;
      }

      // Fetch Physiotherapy tables independently so earlier admin features stay online if 11_physiotherapy.sql is pending
      try {
        const [physioRows, physioSlotRows] = await Promise.all([
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'physiotherapy_services?select=id,doctor_id,name,slug,category,therapist_name,session_duration,price_inr,mrp_inr,preparation,description,image_url,image_path,is_active,created_at&order=created_at.desc&limit=50',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'physiotherapy_slots?select=id,physiotherapy_service_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&order=slot_date.asc,slot_time.asc&limit=50',
          }),
        ]);
        physiotherapyTablesReady = true;
        const doctorMap = new Map(doctors.map((d) => [d.id, d]));
        physiotherapyServices = (Array.isArray(physioRows) ? physioRows : []).map((row) =>
          serializePhysioServiceRow(row, doctorMap)
        );
        const serviceMap = new Map(physiotherapyServices.map((s) => [s.id, s]));
        physiotherapySlots = (Array.isArray(physioSlotRows) ? physioSlotRows : []).map(serializePhysioSlotRow);
        const physioSlotMap = new Map(physiotherapySlots.map((s) => [s.id, s]));

        if (cfg.hasWriteAccess) {
          const physioBookRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.secretKey,
            path: 'physiotherapy_bookings?select=id,booking_number,physiotherapy_service_id,slot_id,doctor_id,patient_name,patient_phone,patient_email,patient_age,visit_mode,village_name,address_line,distance_km,session_fee_inr,visit_fee_inr,total_inr,notes,payment_method,payment_status,payment_reference,booking_status,verified_at,verified_by,created_at&order=created_at.desc&limit=50',
          }).catch(() => []);
          physiotherapyBookings = (Array.isArray(physioBookRows) ? physioBookRows : []).map((row) =>
            serializePhysioBookingRow(row, serviceMap, physioSlotMap, doctorMap)
          );
        }
      } catch {
        physiotherapyTablesReady = false;
      }

      // Fetch Vaccination tables independently so earlier admin features stay online if 12_vaccination.sql is pending
      try {
        const [vacRows, vacSlotRows] = await Promise.all([
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'vaccination_services?select=id,doctor_id,name,slug,category,age_group,dose_info,price_inr,mrp_inr,preparation,description,image_url,image_path,is_active,created_at&order=created_at.desc&limit=50',
          }),
          supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.readKey,
            path: 'vaccination_slots?select=id,vaccination_service_id,doctor_id,slot_date,slot_time,is_booked,booked_at,created_at&order=slot_date.asc,slot_time.asc&limit=50',
          }),
        ]);
        vaccinationTablesReady = true;
        const doctorMap = new Map(doctors.map((d) => [d.id, d]));
        vaccinationServices = (Array.isArray(vacRows) ? vacRows : []).map((row) =>
          serializeVaccinationServiceRow(row, doctorMap)
        );
        const vacServiceMap = new Map(vaccinationServices.map((s) => [s.id, s]));
        vaccinationSlots = (Array.isArray(vacSlotRows) ? vacSlotRows : []).map(serializeVaccinationSlotRow);
        const vacSlotMap = new Map(vaccinationSlots.map((s) => [s.id, s]));

        if (cfg.hasWriteAccess) {
          const vacBookRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.secretKey,
            path: 'vaccination_bookings?select=id,booking_number,vaccination_service_id,slot_id,doctor_id,patient_name,patient_phone,patient_email,patient_age,visit_mode,village_name,address_line,distance_km,vaccine_fee_inr,visit_fee_inr,total_inr,notes,payment_method,payment_status,payment_reference,booking_status,verified_at,verified_by,created_at&order=created_at.desc&limit=50',
          }).catch(() => []);
          vaccinationBookings = (Array.isArray(vacBookRows) ? vacBookRows : []).map((row) =>
            serializeVaccinationBookingRow(row, vacServiceMap, vacSlotMap, doctorMap)
          );
        }
      } catch {
        vaccinationTablesReady = false;
      }

      if (cfg.hasWriteAccess) {
        try {
          const rxRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.secretKey,
            path: 'prescriptions?select=id,reference_number,user_id,patient_name,patient_phone,patient_email,fulfillment_type,village_name,address_line,distance_km,notes,image_bucket,image_path,status,quoted_total_inr,admin_notes,reviewed_by,reviewed_at,created_at,updated_at&order=created_at.desc&limit=100',
          });
          prescriptionsTablesReady = true;
          prescriptions = (Array.isArray(rxRows) ? rxRows : []).map(serializePrescriptionRow);
        } catch {
          prescriptionsTablesReady = false;
        }

        try {
          const staffRows = await supabaseRestRequest({
            url: cfg.url,
            apiKey: cfg.secretKey,
            path: 'delivery_staff?select=id,user_id,email,full_name,phone,role,can_scan_qr,is_active,assigned_by,notes,created_at,updated_at&order=created_at.desc&limit=100',
          });
          deliveryStaffTablesReady = true;
          deliveryStaff = (Array.isArray(staffRows) ? staffRows : []).map(serializeDeliveryStaffRow);
        } catch {
          deliveryStaffTablesReady = false;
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
      servicesTablesReady,
      physiotherapyTablesReady,
      vaccinationTablesReady,
      prescriptionsTablesReady,
      deliveryStaffTablesReady,
      bucketName: SUPABASE_CATALOG_BUCKET,
      error: supabaseError,
    },
    categories,
    products,
    orders: await Promise.all(orders.map((row) => attachOrderQrPasses(row, origin, env))),
    doctors,
    doctorSlots,
    doctorBookings,
    labTests,
    labSlots,
    labBookings,
    physiotherapyServices,
    physiotherapySlots,
    physiotherapyBookings,
    vaccinationServices,
    vaccinationSlots,
    vaccinationBookings,
    prescriptions,
    deliveryStaff,
    registeredUsers,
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

function resolveStoredCatalogImagePath(row, cfg) {
  const directPath = typeof row?.image_path === 'string' ? row.image_path.trim() : '';
  if (directPath) return directPath;
  return extractCatalogObjectPathFromUrl(row?.image_url || '', cfg.url, SUPABASE_CATALOG_BUCKET);
}

async function isCatalogImagePathInUse({
  cfg,
  objectPath,
  excludeCategoryId = '',
  matchPublicUrl = '',
}) {
  const encodedPath = encodeURIComponent(objectPath);
  const encodedUrl = matchPublicUrl ? encodeURIComponent(matchPublicUrl) : '';

  const checkTableRows = (rows, tableName) => {
    if (!Array.isArray(rows)) return false;
    return rows.some((row) => {
      if (tableName === 'categories' && excludeCategoryId && row?.id === excludeCategoryId) {
        return false;
      }
      const rowPath = typeof row?.image_path === 'string' ? row.image_path.trim() : '';
      const rowUrl = typeof row?.image_url === 'string' ? row.image_url.trim() : '';
      if (rowPath && rowPath === objectPath) return true;
      if (matchPublicUrl && rowUrl && rowUrl === matchPublicUrl) return true;
      return false;
    });
  };

  try {
    const [catPathRows, prodPathRows] = await Promise.all([
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `categories?select=id,image_path,image_url&image_path=eq.${encodedPath}&limit=5`,
      }),
      supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `products?select=id,image_path,image_url&image_path=eq.${encodedPath}&limit=5`,
      }),
    ]);

    if (checkTableRows(catPathRows, 'categories') || checkTableRows(prodPathRows, 'products')) {
      return { ok: true, inUse: true };
    }

    if (encodedUrl) {
      const [catUrlRows, prodUrlRows] = await Promise.all([
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.secretKey,
          path: `categories?select=id,image_path,image_url&image_url=eq.${encodedUrl}&limit=5`,
        }),
        supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.secretKey,
          path: `products?select=id,image_path,image_url&image_url=eq.${encodedUrl}&limit=5`,
        }),
      ]);
      if (checkTableRows(catUrlRows, 'categories') || checkTableRows(prodUrlRows, 'products')) {
        return { ok: true, inUse: true };
      }
    }
  } catch (err) {
    return { ok: false, inUse: true, error: err?.message || 'Unable to verify image usage.' };
  }

  // Also check optional clinical service tables if present (ignore missing-relation errors).
  const optionalTables = ['doctors', 'lab_tests', 'physiotherapy_services', 'vaccination_services'];
  for (const table of optionalTables) {
    try {
      const rows = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `${table}?select=id,image_path,image_url&image_path=eq.${encodedPath}&limit=2`,
      });
      if (checkTableRows(rows, table)) {
        return { ok: true, inUse: true };
      }
    } catch (err) {
      if (!isMissingRelationError(err)) {
        // Non-core tables might not exist in minimal setups or test mocks; treat unknown errors safely if they look like connectivity failures.
        if (err?.status >= 500 || err?.status === 0) {
          return { ok: false, inUse: true, error: err?.message || 'Unable to verify image usage.' };
        }
      }
    }
  }

  return { ok: true, inUse: false };
}

async function cleanupUnusedCatalogImage({ cfg, existingRow, excludeCategoryId = '' }) {
  const objectPath = resolveStoredCatalogImagePath(existingRow, cfg);
  if (!objectPath) {
    return { status: 'none', deleted: false, objectPath: '' };
  }

  const existingUrl = typeof existingRow?.image_url === 'string' ? existingRow.image_url.trim() : '';
  const urlMatchesObject =
    extractCatalogObjectPathFromUrl(existingUrl, cfg.url, SUPABASE_CATALOG_BUCKET) === objectPath;

  const usage = await isCatalogImagePathInUse({
    cfg,
    objectPath,
    excludeCategoryId,
    matchPublicUrl: urlMatchesObject ? existingUrl : '',
  });

  if (!usage.ok) {
    return { status: 'check_failed', deleted: false, objectPath };
  }
  if (usage.inUse) {
    return { status: 'still_in_use', deleted: false, objectPath };
  }

  const delResult = await deleteImageFromSupabaseBucket({
    url: cfg.url,
    secretKey: cfg.secretKey,
    bucket: SUPABASE_CATALOG_BUCKET,
    objectPath,
  });

  return {
    status: delResult.ok ? 'deleted' : 'delete_failed',
    deleted: Boolean(delResult.ok),
    objectPath,
  };
}

async function handleAdminUpdateCategory(categoryId, request, env) {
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
      path: `categories?id=eq.${encodeURIComponent(categoryId)}&select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active&limit=1`,
    });
    existing = Array.isArray(rows) ? rows[0] : null;
  } catch (err) {
    return adminErrorResponse('Unable to load the selected category.', err.status || 502);
  }

  if (!existing) {
    return adminErrorResponse('Category not found.', 404);
  }

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const { fields, imageFile } = parsed;
  const patch = {};

  if (fields.name !== undefined) {
    const cleanName =
      typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
    if (cleanName.length < 2 || cleanName.length > 80) {
      return adminErrorResponse('Category name must be between 2 and 80 characters.', 400);
    }
    patch.name = cleanName;
  }

  if (fields.slug !== undefined) {
    const cleanSlug = slugify(fields.slug);
    if (!cleanSlug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)) {
      return adminErrorResponse(
        'Category slug must contain lowercase letters, numbers, or hyphens.',
        400
      );
    }
    patch.slug = cleanSlug;
  }

  if (fields.badge !== undefined) {
    const rawBadge = typeof fields.badge === 'string' ? fields.badge.trim() : '';
    patch.badge = rawBadge ? rawBadge.slice(0, 40) : 'Essential Care';
  }

  if (fields.subtitle !== undefined) {
    patch.subtitle = typeof fields.subtitle === 'string' ? fields.subtitle.trim().slice(0, 120) : '';
  }

  if (fields.description !== undefined) {
    patch.description =
      typeof fields.description === 'string' ? fields.description.trim().slice(0, 400) : '';
  }

  if (fields.displayOrder !== undefined && String(fields.displayOrder).trim() !== '') {
    const parsedOrder = Number.parseInt(String(fields.displayOrder), 10);
    if (!Number.isFinite(parsedOrder) || parsedOrder < 0 || parsedOrder > 9999) {
      return adminErrorResponse('Display order must be a whole number between 0 and 9999.', 400);
    }
    patch.display_order = parsedOrder;
  }

  if (fields.isActive !== undefined) {
    patch.is_active = parseBooleanInput(fields.isActive, existing.is_active !== false);
  }

  const existingStoredPath = resolveStoredCatalogImagePath(existing, cfg);
  let newImagePath = '';
  let shouldCleanupOldImage = false;
  const removeImageRequested = parseBooleanInput(fields.removeImage, false);

  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'categories',
        slugHint: patch.slug || existing.slug || 'category',
        file: imageFile,
      });
      patch.image_url = uploaded.publicUrl;
      patch.image_path = uploaded.objectPath;
      newImagePath = uploaded.objectPath;
      shouldCleanupOldImage = Boolean(existingStoredPath && existingStoredPath !== newImagePath);
    } catch (err) {
      return adminErrorResponse(err.message, err.status || 502);
    }
  } else if (removeImageRequested) {
    const requestedFallback =
      typeof fields.imageUrl === 'string' && isSafeImageUrl(fields.imageUrl)
        ? fields.imageUrl.trim()
        : '';
    const candidateMatchesOld =
      requestedFallback &&
      existingStoredPath &&
      extractCatalogObjectPathFromUrl(requestedFallback, cfg.url, SUPABASE_CATALOG_BUCKET) ===
        existingStoredPath;
    patch.image_url =
      requestedFallback && !candidateMatchesOld
        ? requestedFallback
        : '/images/products/tablets-capsules.svg';
    patch.image_path = '';
    shouldCleanupOldImage = Boolean(existingStoredPath);
  } else if (fields.imageUrl !== undefined) {
    const trimmedImageUrl = typeof fields.imageUrl === 'string' ? fields.imageUrl.trim() : '';
    if (!trimmedImageUrl || !isSafeImageUrl(trimmedImageUrl)) {
      return adminErrorResponse(
        'Please choose a valid preset image or upload a JPEG, PNG, WebP, or SVG image.',
        400
      );
    }
    if (trimmedImageUrl !== existing.image_url) {
      const nextPath = extractCatalogObjectPathFromUrl(
        trimmedImageUrl,
        cfg.url,
        SUPABASE_CATALOG_BUCKET
      );
      patch.image_url = trimmedImageUrl;
      patch.image_path = nextPath;
      shouldCleanupOldImage = Boolean(existingStoredPath && existingStoredPath !== nextPath);
    }
  }

  if (Object.keys(patch).length === 0) {
    return adminErrorResponse('No category updates provided.', 400);
  }

  let updatedRow;
  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `categories?id=eq.${encodeURIComponent(categoryId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    updatedRow = Array.isArray(updated) ? updated[0] : updated;
    if (!updatedRow) {
      if (newImagePath) {
        await deleteImageFromSupabaseBucket({
          url: cfg.url,
          secretKey: cfg.secretKey,
          objectPath: newImagePath,
        });
      }
      return adminErrorResponse('Category not found.', 404);
    }
  } catch (err) {
    if (newImagePath) {
      await deleteImageFromSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        objectPath: newImagePath,
      });
    }
    const status = err.code === '23505' ? 409 : err.status || 502;
    return adminErrorResponse(
      err.code === '23505'
        ? `A category with slug "${patch.slug || existing.slug}" already exists.`
        : 'Unable to update this category right now.',
      status
    );
  }

  const cleanup = shouldCleanupOldImage
    ? await cleanupUnusedCatalogImage({ cfg, existingRow: existing, excludeCategoryId: categoryId })
    : { status: 'none', deleted: false };

  return adminJsonResponse({
    ok: true,
    category: serializeCategoryRow(updatedRow),
    previousImageDeleted: cleanup.deleted,
    imageCleanupStatus: cleanup.status,
  });
}

async function handleAdminDeleteCategoryImage(categoryId, env) {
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
      path: `categories?id=eq.${encodeURIComponent(categoryId)}&select=id,name,slug,badge,subtitle,description,image_url,image_path,display_order,is_active&limit=1`,
    });
    existing = Array.isArray(rows) ? rows[0] : null;
  } catch (err) {
    return adminErrorResponse('Unable to load the selected category.', err.status || 502);
  }

  if (!existing) {
    return adminErrorResponse('Category not found.', 404);
  }

  let updatedRow;
  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `categories?id=eq.${encodeURIComponent(categoryId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        image_url: '/images/products/tablets-capsules.svg',
        image_path: '',
      },
    });
    updatedRow = Array.isArray(updated) ? updated[0] : updated;
    if (!updatedRow) {
      return adminErrorResponse('Category not found.', 404);
    }
  } catch (err) {
    return adminErrorResponse('Unable to remove category image right now.', err.status || 502);
  }

  const cleanup = await cleanupUnusedCatalogImage({
    cfg,
    existingRow: existing,
    excludeCategoryId: categoryId,
  });

  return adminJsonResponse({
    ok: true,
    category: serializeCategoryRow(updatedRow),
    previousImageDeleted: cleanup.deleted,
    imageCleanupStatus: cleanup.status,
  });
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
      path: `categories?id=eq.${encodeURIComponent(categoryId)}&select=id,image_url,image_path&limit=1`,
    });
    existing = Array.isArray(rows) ? rows[0] : null;
  } catch (err) {
    return adminErrorResponse('Unable to load the selected category.', err.status || 502);
  }

  if (!existing) {
    return adminErrorResponse('Category not found.', 404);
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
    return adminErrorResponse('Unable to delete this category right now.', err.status || 502);
  }

  const cleanup = await cleanupUnusedCatalogImage({
    cfg,
    existingRow: existing,
    excludeCategoryId: categoryId,
  });

  return adminJsonResponse({
    ok: true,
    deletedId: categoryId,
    previousImageDeleted: cleanup.deleted,
    imageCleanupStatus: cleanup.status,
  });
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

function normalizeSlotDatesAndTimes(fields) {
  const slotDate = typeof fields.slotDate === 'string' ? fields.slotDate.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slotDate)) {
    return { ok: false, error: 'Please select a valid date (YYYY-MM-DD).' };
  }

  const rawTimes = Array.isArray(fields.slotTimes)
    ? fields.slotTimes
    : typeof fields.slotTimes === 'string' && fields.slotTimes.trim().startsWith('[')
      ? JSON.parse(fields.slotTimes)
      : fields.slotTime
        ? [fields.slotTime]
        : [];

  const cleanTimes = [...new Set(
    rawTimes
      .map((t) => String(t || '').trim().replace(/\s+/g, ' ').slice(0, 60))
      .filter((t) => t.length >= 3)
  )];

  if (cleanTimes.length === 0 || cleanTimes.length > 24) {
    return { ok: false, error: 'Please provide between 1 and 24 valid daily time slots.' };
  }

  return { ok: true, slotDate, cleanTimes };
}

async function handleAdminCreateDoctor(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);
  const { fields, imageFile } = parsed;

  const fullName =
    typeof fields.fullName === 'string' ? fields.fullName.trim().replace(/\s+/g, ' ') : '';
  if (fullName.length < 2 || fullName.length > 100) {
    return adminErrorResponse('Doctor full name must be between 2 and 100 characters.', 400);
  }

  const specialty =
    typeof fields.specialty === 'string' && fields.specialty.trim()
      ? fields.specialty.trim().slice(0, 80)
      : 'General Physician';
  const qualification =
    typeof fields.qualification === 'string' && fields.qualification.trim()
      ? fields.qualification.trim().slice(0, 80)
      : 'MBBS';
  const experienceYears = Number.parseInt(String(fields.experienceYears ?? 0), 10);
  if (!Number.isInteger(experienceYears) || experienceYears < 0 || experienceYears > 80) {
    return adminErrorResponse('Experience years must be between 0 and 80.', 400);
  }

  const feeInr = Number(fields.consultationFeeInr);
  if (!Number.isFinite(feeInr) || feeInr <= 0) {
    return adminErrorResponse('Consultation fee must be a positive amount.', 400);
  }

  const serviceScope =
    fields.serviceScope === 'consultation' ||
    fields.serviceScope === 'lab_test' ||
    fields.serviceScope === 'both'
      ? fields.serviceScope
      : 'both';

  const baseSlug = slugify(fields.slug || fullName) || 'doctor';
  const cleanSlug = `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`;

  let imageUrl = isSafeImageUrl(fields.imageUrl) ? fields.imageUrl.trim() : '/images/doctor.png';
  let imagePath = '';

  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'doctors',
        slugHint: baseSlug,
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
      path: 'doctors',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        full_name: fullName,
        slug: cleanSlug,
        specialty,
        qualification,
        experience_years: experienceYears,
        consultation_fee_inr: Number(feeInr.toFixed(2)),
        service_scope: serviceScope,
        bio: typeof fields.bio === 'string' ? fields.bio.trim().slice(0, 400) : '',
        image_url: imageUrl,
        image_path: imagePath,
        is_active: parseBooleanInput(fields.isActive, true),
      },
    });
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    return adminJsonResponse({ ok: true, doctor: serializeDoctorRow(row) }, 201);
  } catch (err) {
    if (imagePath) {
      await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: imagePath });
    }
    return adminErrorResponse(err.message, err.status || 502);
  }
}

async function handleAdminDeleteDoctor(doctorId, env) {
  if (!UUID_REGEX.test(doctorId)) {
    return adminErrorResponse('Invalid doctor ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  let existing;
  try {
    const rows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `doctors?id=eq.${encodeURIComponent(doctorId)}&select=id,image_path&limit=1`,
    });
    existing = Array.isArray(rows) ? rows[0] : null;
  } catch (err) {
    return adminErrorResponse(err.message, err.status || 502);
  }
  if (!existing) return adminErrorResponse('Doctor not found.', 404);

  try {
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `doctors?id=eq.${encodeURIComponent(doctorId)}`,
      method: 'DELETE',
    });
  } catch (err) {
    if (err.code === '23503') {
      return adminErrorResponse(
        'Cannot remove this doctor because consultation or lab bookings reference them.',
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
  return adminJsonResponse({ ok: true, deletedId: doctorId });
}

async function handleAdminAddDoctorSlots(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);
  const doctorId = typeof parsed.data.doctorId === 'string' ? parsed.data.doctorId.trim() : '';
  if (!UUID_REGEX.test(doctorId)) {
    return adminErrorResponse('Please select a valid doctor.', 400);
  }

  let dateTimes;
  try {
    dateTimes = normalizeSlotDatesAndTimes(parsed.data);
  } catch {
    return adminErrorResponse('Invalid slot times payload.', 400);
  }
  if (!dateTimes.ok) return adminErrorResponse(dateTimes.error, 400);

  const existingRows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `doctor_slots?doctor_id=eq.${encodeURIComponent(doctorId)}&slot_date=eq.${encodeURIComponent(
      dateTimes.slotDate
    )}&select=slot_time`,
  }).catch(() => []);
  const existingSet = new Set(
    (Array.isArray(existingRows) ? existingRows : []).map((r) => String(r.slot_time).toLowerCase())
  );
  const newTimes = dateTimes.cleanTimes.filter((t) => !existingSet.has(t.toLowerCase()));
  if (newTimes.length === 0) {
    return adminErrorResponse('All selected time slots already exist for this doctor on that date.', 409);
  }

  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'doctor_slots',
      method: 'POST',
      prefer: 'return=representation',
      body: newTimes.map((slotTime) => ({
        doctor_id: doctorId,
        slot_date: dateTimes.slotDate,
        slot_time: slotTime,
        is_booked: false,
      })),
    });
    const rows = Array.isArray(inserted) ? inserted : [inserted];
    return adminJsonResponse(
      {
        ok: true,
        slots: rows.map(serializeDoctorSlotRow),
        skippedCount: dateTimes.cleanTimes.length - newTimes.length,
      },
      201
    );
  } catch (err) {
    return adminErrorResponse(err.message, err.status === 409 || err.code === '23505' ? 409 : err.status || 502);
  }
}

async function handleAdminDeleteDoctorSlot(slotId, env) {
  if (!UUID_REGEX.test(slotId)) return adminErrorResponse('Invalid slot ID.', 400);
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `doctor_slots?id=eq.${encodeURIComponent(slotId)}&select=id,is_booked&limit=1`,
  }).catch(() => []);
  const slot = Array.isArray(rows) ? rows[0] : null;
  if (!slot) return adminErrorResponse('Slot not found.', 404);
  if (slot.is_booked) {
    return adminErrorResponse('Cannot delete a time slot that is already booked by a patient.', 409);
  }

  await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `doctor_slots?id=eq.${encodeURIComponent(slotId)}`,
    method: 'DELETE',
  });
  return adminJsonResponse({ ok: true, deletedId: slotId });
}

async function handleAdminCreateLabTest(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);
  const { fields, imageFile } = parsed;

  const name = typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 120) {
    return adminErrorResponse('Lab test name must be between 2 and 120 characters.', 400);
  }

  const priceInr = Number(fields.priceInr ?? fields.price);
  if (!Number.isFinite(priceInr) || priceInr <= 0) {
    return adminErrorResponse('Lab test price must be a positive amount.', 400);
  }
  const rawMrp = fields.mrpInr ?? fields.mrp;
  const mrpInr = rawMrp !== undefined && rawMrp !== '' && rawMrp !== null ? Number(rawMrp) : priceInr;
  if (!Number.isFinite(mrpInr) || mrpInr < priceInr) {
    return adminErrorResponse('Lab test MRP must be greater than or equal to the selling price.', 400);
  }

  const doctorId =
    typeof fields.doctorId === 'string' && UUID_REGEX.test(fields.doctorId.trim())
      ? fields.doctorId.trim()
      : null;

  const baseSlug = slugify(fields.slug || name) || 'lab-test';
  const cleanSlug = `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`;

  let imageUrl = isSafeImageUrl(fields.imageUrl)
    ? fields.imageUrl.trim()
    : '/images/products/medical-devices.svg';
  let imagePath = '';

  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'lab-tests',
        slugHint: baseSlug,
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
      path: 'lab_tests',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        doctor_id: doctorId,
        name,
        slug: cleanSlug,
        category:
          typeof fields.category === 'string' && fields.category.trim()
            ? fields.category.trim().slice(0, 60)
            : 'Diagnostic Test',
        sample_type:
          typeof fields.sampleType === 'string' && fields.sampleType.trim()
            ? fields.sampleType.trim().slice(0, 60)
            : 'Blood Sample',
        price_inr: Number(priceInr.toFixed(2)),
        mrp_inr: Number(mrpInr.toFixed(2)),
        report_time:
          typeof fields.reportTime === 'string' && fields.reportTime.trim()
            ? fields.reportTime.trim().slice(0, 60)
            : 'Same Day (6-8 hrs)',
        preparation:
          typeof fields.preparation === 'string' && fields.preparation.trim()
            ? fields.preparation.trim().slice(0, 160)
            : 'No special preparation required',
        description: typeof fields.description === 'string' ? fields.description.trim().slice(0, 400) : '',
        image_url: imageUrl,
        image_path: imagePath,
        is_active: parseBooleanInput(fields.isActive, true),
      },
    });
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    return adminJsonResponse({ ok: true, labTest: serializeLabTestRow(row) }, 201);
  } catch (err) {
    if (imagePath) {
      await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: imagePath });
    }
    return adminErrorResponse(err.message, err.status || 502);
  }
}

async function handleAdminDeleteLabTest(testId, env) {
  if (!UUID_REGEX.test(testId)) return adminErrorResponse('Invalid lab test ID.', 400);
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `lab_tests?id=eq.${encodeURIComponent(testId)}&select=id,image_path&limit=1`,
  }).catch(() => []);
  const existing = Array.isArray(rows) ? rows[0] : null;
  if (!existing) return adminErrorResponse('Lab test not found.', 404);

  try {
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `lab_tests?id=eq.${encodeURIComponent(testId)}`,
      method: 'DELETE',
    });
  } catch (err) {
    if (err.code === '23503') {
      return adminErrorResponse('Cannot delete a lab test that already has patient bookings.', 409);
    }
    return adminErrorResponse(err.message, err.status || 502);
  }

  if (existing.image_path) {
    await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: existing.image_path });
  }
  return adminJsonResponse({ ok: true, deletedId: testId });
}

async function handleAdminAddLabSlots(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const labTestId = typeof parsed.data.labTestId === 'string' ? parsed.data.labTestId.trim() : '';
  if (!UUID_REGEX.test(labTestId)) {
    return adminErrorResponse('Please select a valid lab test.', 400);
  }
  const doctorId =
    typeof parsed.data.doctorId === 'string' && UUID_REGEX.test(parsed.data.doctorId.trim())
      ? parsed.data.doctorId.trim()
      : null;

  let dateTimes;
  try {
    dateTimes = normalizeSlotDatesAndTimes(parsed.data);
  } catch {
    return adminErrorResponse('Invalid lab slot times payload.', 400);
  }
  if (!dateTimes.ok) return adminErrorResponse(dateTimes.error, 400);

  const existingRows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `lab_test_slots?lab_test_id=eq.${encodeURIComponent(labTestId)}&slot_date=eq.${encodeURIComponent(
      dateTimes.slotDate
    )}&select=slot_time`,
  }).catch(() => []);
  const existingSet = new Set(
    (Array.isArray(existingRows) ? existingRows : []).map((r) => String(r.slot_time).toLowerCase())
  );
  const newTimes = dateTimes.cleanTimes.filter((t) => !existingSet.has(t.toLowerCase()));
  if (newTimes.length === 0) {
    return adminErrorResponse('All selected time slots already exist for this lab test on that date.', 409);
  }

  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'lab_test_slots',
      method: 'POST',
      prefer: 'return=representation',
      body: newTimes.map((slotTime) => ({
        lab_test_id: labTestId,
        doctor_id: doctorId,
        slot_date: dateTimes.slotDate,
        slot_time: slotTime,
        is_booked: false,
      })),
    });
    const rows = Array.isArray(inserted) ? inserted : [inserted];
    return adminJsonResponse(
      {
        ok: true,
        slots: rows.map(serializeLabSlotRow),
        skippedCount: dateTimes.cleanTimes.length - newTimes.length,
      },
      201
    );
  } catch (err) {
    return adminErrorResponse(err.message, err.status === 409 || err.code === '23505' ? 409 : err.status || 502);
  }
}

async function handleAdminDeleteLabSlot(slotId, env) {
  if (!UUID_REGEX.test(slotId)) return adminErrorResponse('Invalid lab slot ID.', 400);
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `lab_test_slots?id=eq.${encodeURIComponent(slotId)}&select=id,is_booked&limit=1`,
  }).catch(() => []);
  const slot = Array.isArray(rows) ? rows[0] : null;
  if (!slot) return adminErrorResponse('Lab slot not found.', 404);
  if (slot.is_booked) {
    return adminErrorResponse('Cannot delete a lab slot that is already booked by a patient.', 409);
  }

  await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `lab_test_slots?id=eq.${encodeURIComponent(slotId)}`,
    method: 'DELETE',
  });
  return adminJsonResponse({ ok: true, deletedId: slotId });
}

function buildPhysioFieldsPatch(fields, { partial = false } = {}) {
  const patch = {};
  if (!partial || fields.name !== undefined) {
    const name = typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
    if (name.length < 2 || name.length > 120) {
      return { ok: false, error: 'Physiotherapy service name must be between 2 and 120 characters.' };
    }
    patch.name = name;
  }

  let priceInr = null;
  if (!partial || fields.priceInr !== undefined || fields.price !== undefined) {
    priceInr = Number(fields.priceInr ?? fields.price);
    if (!Number.isFinite(priceInr) || priceInr <= 0) {
      return { ok: false, error: 'Session fee must be a positive amount.' };
    }
    patch.price_inr = Number(priceInr.toFixed(2));
  }

  if (!partial || fields.mrpInr !== undefined || fields.mrp !== undefined || priceInr !== null) {
    const rawMrp = fields.mrpInr ?? fields.mrp;
    const basePrice = priceInr ?? Number(fields.existingPriceInr ?? 0);
    const mrpInr =
      rawMrp !== undefined && rawMrp !== '' && rawMrp !== null
        ? Number(rawMrp)
        : basePrice;
    if (!Number.isFinite(mrpInr) || (basePrice > 0 && mrpInr < basePrice)) {
      return { ok: false, error: 'Session MRP must be greater than or equal to the selling fee.' };
    }
    if (!partial || rawMrp !== undefined) {
      patch.mrp_inr = Number(mrpInr.toFixed(2));
    }
  }

  if (!partial || fields.category !== undefined) {
    patch.category =
      typeof fields.category === 'string' && fields.category.trim()
        ? fields.category.trim().slice(0, 60)
        : 'Orthopedic Rehab';
  }
  if (!partial || fields.therapistName !== undefined) {
    patch.therapist_name =
      typeof fields.therapistName === 'string' && fields.therapistName.trim()
        ? fields.therapistName.trim().slice(0, 80)
        : 'Certified Physiotherapist';
  }
  if (!partial || fields.sessionDuration !== undefined) {
    patch.session_duration =
      typeof fields.sessionDuration === 'string' && fields.sessionDuration.trim()
        ? fields.sessionDuration.trim().slice(0, 40)
        : '45 mins';
  }
  if (!partial || fields.preparation !== undefined) {
    patch.preparation =
      typeof fields.preparation === 'string' && fields.preparation.trim()
        ? fields.preparation.trim().slice(0, 160)
        : 'Wear comfortable clothing';
  }
  if (!partial || fields.description !== undefined) {
    patch.description =
      typeof fields.description === 'string' ? fields.description.trim().slice(0, 400) : '';
  }
  if (!partial || fields.doctorId !== undefined) {
    patch.doctor_id =
      typeof fields.doctorId === 'string' && UUID_REGEX.test(fields.doctorId.trim())
        ? fields.doctorId.trim()
        : null;
  }
  if (!partial || fields.isActive !== undefined) {
    patch.is_active = parseBooleanInput(fields.isActive, true);
  }

  return { ok: true, patch };
}

async function handleAdminCreatePhysioService(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);
  const { fields, imageFile } = parsed;

  const validated = buildPhysioFieldsPatch(fields, { partial: false });
  if (!validated.ok) return adminErrorResponse(validated.error, 400);

  const baseSlug = slugify(fields.slug || validated.patch.name) || 'physiotherapy';
  const cleanSlug = `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`;

  let imageUrl = isSafeImageUrl(fields.imageUrl)
    ? fields.imageUrl.trim()
    : '/images/products/medical-devices.svg';
  let imagePath = '';

  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'physiotherapy',
        slugHint: baseSlug,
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
      path: 'physiotherapy_services',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        ...validated.patch,
        slug: cleanSlug,
        image_url: imageUrl,
        image_path: imagePath,
      },
    });
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    return adminJsonResponse({ ok: true, physiotherapyService: serializePhysioServiceRow(row) }, 201);
  } catch (err) {
    if (imagePath) {
      await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: imagePath });
    }
    return adminErrorResponse(err.message, err.status || 502);
  }
}

async function handleAdminUpdatePhysioService(serviceId, request, env) {
  if (!UUID_REGEX.test(serviceId)) {
    return adminErrorResponse('Invalid physiotherapy service ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const existingRows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `physiotherapy_services?id=eq.${encodeURIComponent(serviceId)}&select=id,price_inr,mrp_inr,image_url,image_path&limit=1`,
  }).catch(() => []);
  const existing = Array.isArray(existingRows) ? existingRows[0] : null;
  if (!existing) return adminErrorResponse('Physiotherapy service not found.', 404);

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);
  const { fields, imageFile } = parsed;

  const validated = buildPhysioFieldsPatch(
    { ...fields, existingPriceInr: fields.priceInr ?? fields.price ?? existing.price_inr },
    { partial: true }
  );
  if (!validated.ok) return adminErrorResponse(validated.error, 400);

  if (
    validated.patch.price_inr !== undefined &&
    validated.patch.mrp_inr === undefined &&
    Number(existing.mrp_inr) < validated.patch.price_inr
  ) {
    validated.patch.mrp_inr = validated.patch.price_inr;
  }

  let newImagePath = '';
  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'physiotherapy',
        slugHint: slugify(validated.patch.name || 'physiotherapy') || 'physiotherapy',
        file: imageFile,
      });
      validated.patch.image_url = uploaded.publicUrl;
      validated.patch.image_path = uploaded.objectPath;
      newImagePath = uploaded.objectPath;
    } catch (err) {
      return adminErrorResponse(err.message, err.status || 502);
    }
  } else if (fields.imageUrl !== undefined && isSafeImageUrl(fields.imageUrl)) {
    validated.patch.image_url = fields.imageUrl.trim();
  }

  if (Object.keys(validated.patch).length === 0) {
    return adminErrorResponse('No updates provided.', 400);
  }

  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `physiotherapy_services?id=eq.${encodeURIComponent(serviceId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: validated.patch,
    });
    const row = Array.isArray(updated) ? updated[0] : updated;
    if (!row) return adminErrorResponse('Physiotherapy service not found.', 404);
    if (newImagePath && existing.image_path) {
      await deleteImageFromSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        objectPath: existing.image_path,
      });
    }
    return adminJsonResponse({ ok: true, physiotherapyService: serializePhysioServiceRow(row) });
  } catch (err) {
    if (newImagePath) {
      await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: newImagePath });
    }
    return adminErrorResponse(err.message, err.status || 502);
  }
}

async function handleAdminDeletePhysioService(serviceId, env) {
  if (!UUID_REGEX.test(serviceId)) return adminErrorResponse('Invalid physiotherapy service ID.', 400);
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `physiotherapy_services?id=eq.${encodeURIComponent(serviceId)}&select=id,image_path&limit=1`,
  }).catch(() => []);
  const existing = Array.isArray(rows) ? rows[0] : null;
  if (!existing) return adminErrorResponse('Physiotherapy service not found.', 404);

  try {
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `physiotherapy_services?id=eq.${encodeURIComponent(serviceId)}`,
      method: 'DELETE',
    });
  } catch (err) {
    if (err.code === '23503') {
      return adminErrorResponse(
        'Cannot delete a physiotherapy service that already has patient bookings. Pause it instead.',
        409
      );
    }
    return adminErrorResponse(err.message, err.status || 502);
  }

  if (existing.image_path) {
    await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: existing.image_path });
  }
  return adminJsonResponse({ ok: true, deletedId: serviceId });
}

async function handleAdminAddPhysioSlots(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const physiotherapyServiceId =
    typeof parsed.data.physiotherapyServiceId === 'string' ? parsed.data.physiotherapyServiceId.trim() : '';
  if (!UUID_REGEX.test(physiotherapyServiceId)) {
    return adminErrorResponse('Please select a valid physiotherapy service.', 400);
  }
  const doctorId =
    typeof parsed.data.doctorId === 'string' && UUID_REGEX.test(parsed.data.doctorId.trim())
      ? parsed.data.doctorId.trim()
      : null;

  let dateTimes;
  try {
    dateTimes = normalizeSlotDatesAndTimes(parsed.data);
  } catch {
    return adminErrorResponse('Invalid physiotherapy slot times payload.', 400);
  }
  if (!dateTimes.ok) return adminErrorResponse(dateTimes.error, 400);

  const existingRows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `physiotherapy_slots?physiotherapy_service_id=eq.${encodeURIComponent(
      physiotherapyServiceId
    )}&slot_date=eq.${encodeURIComponent(dateTimes.slotDate)}&select=slot_time`,
  }).catch(() => []);
  const existingSet = new Set(
    (Array.isArray(existingRows) ? existingRows : []).map((r) => String(r.slot_time).toLowerCase())
  );
  const newTimes = dateTimes.cleanTimes.filter((t) => !existingSet.has(t.toLowerCase()));
  if (newTimes.length === 0) {
    return adminErrorResponse('All selected time slots already exist for this physiotherapy session on that date.', 409);
  }

  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'physiotherapy_slots',
      method: 'POST',
      prefer: 'return=representation',
      body: newTimes.map((slotTime) => ({
        physiotherapy_service_id: physiotherapyServiceId,
        doctor_id: doctorId,
        slot_date: dateTimes.slotDate,
        slot_time: slotTime,
        is_booked: false,
      })),
    });
    const rows = Array.isArray(inserted) ? inserted : [inserted];
    return adminJsonResponse(
      {
        ok: true,
        slots: rows.map(serializePhysioSlotRow),
        skippedCount: dateTimes.cleanTimes.length - newTimes.length,
      },
      201
    );
  } catch (err) {
    return adminErrorResponse(err.message, err.status === 409 || err.code === '23505' ? 409 : err.status || 502);
  }
}

async function handleAdminDeletePhysioSlot(slotId, env) {
  if (!UUID_REGEX.test(slotId)) return adminErrorResponse('Invalid physiotherapy slot ID.', 400);
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `physiotherapy_slots?id=eq.${encodeURIComponent(slotId)}&select=id,is_booked&limit=1`,
  }).catch(() => []);
  const slot = Array.isArray(rows) ? rows[0] : null;
  if (!slot) return adminErrorResponse('Physiotherapy slot not found.', 404);
  if (slot.is_booked) {
    return adminErrorResponse('Cannot delete a physiotherapy slot that is already booked by a patient.', 409);
  }

  await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `physiotherapy_slots?id=eq.${encodeURIComponent(slotId)}`,
    method: 'DELETE',
  });
  return adminJsonResponse({ ok: true, deletedId: slotId });
}

async function handleAdminUpdatePhysioBooking(bookingId, request, env, session) {
  if (!UUID_REGEX.test(bookingId)) {
    return adminErrorResponse('Invalid physiotherapy booking ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 16 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const patch = {};
  if (parsed.data.bookingStatus !== undefined) {
    const cleanStatus = String(parsed.data.bookingStatus || '').trim();
    if (!['confirmed', 'completed', 'cancelled'].includes(cleanStatus)) {
      return adminErrorResponse('Invalid booking status.', 400);
    }
    patch.booking_status = cleanStatus;
    if (cleanStatus === 'completed') {
      patch.verified_at = new Date().toISOString();
      patch.verified_by = session.admin.email;
    }
  }
  if (parsed.data.paymentStatus !== undefined) {
    const cleanPay = String(parsed.data.paymentStatus || '').trim();
    if (!['pending', 'paid', 'failed'].includes(cleanPay)) {
      return adminErrorResponse('Invalid payment status.', 400);
    }
    patch.payment_status = cleanPay;
  }

  if (Object.keys(patch).length === 0) {
    return adminErrorResponse('Please provide a valid physiotherapy booking update.', 400);
  }

  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `physiotherapy_bookings?id=eq.${encodeURIComponent(bookingId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    const row = Array.isArray(updated) ? updated[0] : updated;
    if (!row) return adminErrorResponse('Physiotherapy booking not found.', 404);
    return adminJsonResponse({ ok: true, booking: serializePhysioBookingRow(row) });
  } catch (err) {
    return adminErrorResponse(err.message || 'Unable to update physiotherapy booking.', err.status || 502);
  }
}

function buildVaccinationFieldsPatch(fields, { partial = false } = {}) {
  const patch = {};
  if (!partial || fields.name !== undefined) {
    const name = typeof fields.name === 'string' ? fields.name.trim().replace(/\s+/g, ' ') : '';
    if (name.length < 2 || name.length > 120) {
      return { ok: false, error: 'Vaccination service name must be between 2 and 120 characters.' };
    }
    patch.name = name;
  }

  let priceInr = null;
  if (!partial || fields.priceInr !== undefined || fields.price !== undefined) {
    priceInr = Number(fields.priceInr ?? fields.price);
    if (!Number.isFinite(priceInr) || priceInr <= 0) {
      return { ok: false, error: 'Vaccine fee must be a positive amount.' };
    }
    patch.price_inr = Number(priceInr.toFixed(2));
  }

  if (!partial || fields.mrpInr !== undefined || fields.mrp !== undefined || priceInr !== null) {
    const rawMrp = fields.mrpInr ?? fields.mrp;
    const basePrice = priceInr ?? Number(fields.existingPriceInr ?? 0);
    const mrpInr =
      rawMrp !== undefined && rawMrp !== '' && rawMrp !== null
        ? Number(rawMrp)
        : basePrice;
    if (!Number.isFinite(mrpInr) || (basePrice > 0 && mrpInr < basePrice)) {
      return { ok: false, error: 'Vaccine MRP must be greater than or equal to the selling fee.' };
    }
    if (!partial || rawMrp !== undefined) {
      patch.mrp_inr = Number(mrpInr.toFixed(2));
    }
  }

  if (!partial || fields.category !== undefined) {
    patch.category =
      typeof fields.category === 'string' && fields.category.trim()
        ? fields.category.trim().slice(0, 60)
        : 'Adult Vaccination';
  }
  if (!partial || fields.ageGroup !== undefined) {
    patch.age_group =
      typeof fields.ageGroup === 'string' && fields.ageGroup.trim()
        ? fields.ageGroup.trim().slice(0, 80)
        : 'All Ages';
  }
  if (!partial || fields.doseInfo !== undefined) {
    patch.dose_info =
      typeof fields.doseInfo === 'string' && fields.doseInfo.trim()
        ? fields.doseInfo.trim().slice(0, 60)
        : 'Single Dose';
  }
  if (!partial || fields.preparation !== undefined) {
    patch.preparation =
      typeof fields.preparation === 'string' && fields.preparation.trim()
        ? fields.preparation.trim().slice(0, 160)
        : 'Carry previous immunization card if available';
  }
  if (!partial || fields.description !== undefined) {
    patch.description =
      typeof fields.description === 'string' ? fields.description.trim().slice(0, 400) : '';
  }
  if (!partial || fields.doctorId !== undefined) {
    patch.doctor_id =
      typeof fields.doctorId === 'string' && UUID_REGEX.test(fields.doctorId.trim())
        ? fields.doctorId.trim()
        : null;
  }
  if (!partial || fields.isActive !== undefined) {
    patch.is_active = parseBooleanInput(fields.isActive, true);
  }

  return { ok: true, patch };
}

async function handleAdminCreateVaccinationService(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);
  const { fields, imageFile } = parsed;

  const validated = buildVaccinationFieldsPatch(fields, { partial: false });
  if (!validated.ok) return adminErrorResponse(validated.error, 400);

  const baseSlug = slugify(fields.slug || validated.patch.name) || 'vaccination';
  const cleanSlug = `${baseSlug}-${crypto.randomUUID().slice(0, 6)}`;

  let imageUrl = isSafeImageUrl(fields.imageUrl)
    ? fields.imageUrl.trim()
    : '/images/products/medical-devices.svg';
  let imagePath = '';

  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'vaccination',
        slugHint: baseSlug,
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
      path: 'vaccination_services',
      method: 'POST',
      prefer: 'return=representation',
      body: {
        ...validated.patch,
        slug: cleanSlug,
        image_url: imageUrl,
        image_path: imagePath,
      },
    });
    const row = Array.isArray(inserted) ? inserted[0] : inserted;
    return adminJsonResponse({ ok: true, vaccinationService: serializeVaccinationServiceRow(row) }, 201);
  } catch (err) {
    if (imagePath) {
      await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: imagePath });
    }
    return adminErrorResponse(err.message, err.status || 502);
  }
}

async function handleAdminUpdateVaccinationService(serviceId, request, env) {
  if (!UUID_REGEX.test(serviceId)) {
    return adminErrorResponse('Invalid vaccination service ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const existingRows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `vaccination_services?id=eq.${encodeURIComponent(serviceId)}&select=id,price_inr,mrp_inr,image_url,image_path&limit=1`,
  }).catch(() => []);
  const existing = Array.isArray(existingRows) ? existingRows[0] : null;
  if (!existing) return adminErrorResponse('Vaccination service not found.', 404);

  const parsed = await parseMultipartOrJson(request);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);
  const { fields, imageFile } = parsed;

  const validated = buildVaccinationFieldsPatch(
    { ...fields, existingPriceInr: fields.priceInr ?? fields.price ?? existing.price_inr },
    { partial: true }
  );
  if (!validated.ok) return adminErrorResponse(validated.error, 400);

  if (
    validated.patch.price_inr !== undefined &&
    validated.patch.mrp_inr === undefined &&
    Number(existing.mrp_inr) < validated.patch.price_inr
  ) {
    validated.patch.mrp_inr = validated.patch.price_inr;
  }

  let newImagePath = '';
  if (imageFile && imageFile.size > 0) {
    try {
      const uploaded = await uploadImageToSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        bucket: SUPABASE_CATALOG_BUCKET,
        folder: 'vaccination',
        slugHint: slugify(validated.patch.name || 'vaccination') || 'vaccination',
        file: imageFile,
      });
      validated.patch.image_url = uploaded.publicUrl;
      validated.patch.image_path = uploaded.objectPath;
      newImagePath = uploaded.objectPath;
    } catch (err) {
      return adminErrorResponse(err.message, err.status || 502);
    }
  } else if (fields.imageUrl !== undefined && isSafeImageUrl(fields.imageUrl)) {
    validated.patch.image_url = fields.imageUrl.trim();
  }

  if (Object.keys(validated.patch).length === 0) {
    return adminErrorResponse('No updates provided.', 400);
  }

  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `vaccination_services?id=eq.${encodeURIComponent(serviceId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: validated.patch,
    });
    const row = Array.isArray(updated) ? updated[0] : updated;
    if (!row) return adminErrorResponse('Vaccination service not found.', 404);
    if (newImagePath && existing.image_path) {
      await deleteImageFromSupabaseBucket({
        url: cfg.url,
        secretKey: cfg.secretKey,
        objectPath: existing.image_path,
      });
    }
    return adminJsonResponse({ ok: true, vaccinationService: serializeVaccinationServiceRow(row) });
  } catch (err) {
    if (newImagePath) {
      await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: newImagePath });
    }
    return adminErrorResponse(err.message, err.status || 502);
  }
}

async function handleAdminDeleteVaccinationService(serviceId, env) {
  if (!UUID_REGEX.test(serviceId)) return adminErrorResponse('Invalid vaccination service ID.', 400);
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `vaccination_services?id=eq.${encodeURIComponent(serviceId)}&select=id,image_path&limit=1`,
  }).catch(() => []);
  const existing = Array.isArray(rows) ? rows[0] : null;
  if (!existing) return adminErrorResponse('Vaccination service not found.', 404);

  try {
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `vaccination_services?id=eq.${encodeURIComponent(serviceId)}`,
      method: 'DELETE',
    });
  } catch (err) {
    if (err.code === '23503') {
      return adminErrorResponse(
        'Cannot delete a vaccination service that already has patient bookings. Pause it instead.',
        409
      );
    }
    return adminErrorResponse(err.message, err.status || 502);
  }

  if (existing.image_path) {
    await deleteImageFromSupabaseBucket({ url: cfg.url, secretKey: cfg.secretKey, objectPath: existing.image_path });
  }
  return adminJsonResponse({ ok: true, deletedId: serviceId });
}

async function handleAdminAddVaccinationSlots(request, env) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const vaccinationServiceId =
    typeof parsed.data.vaccinationServiceId === 'string' ? parsed.data.vaccinationServiceId.trim() : '';
  if (!UUID_REGEX.test(vaccinationServiceId)) {
    return adminErrorResponse('Please select a valid vaccination service.', 400);
  }
  const doctorId =
    typeof parsed.data.doctorId === 'string' && UUID_REGEX.test(parsed.data.doctorId.trim())
      ? parsed.data.doctorId.trim()
      : null;

  let dateTimes;
  try {
    dateTimes = normalizeSlotDatesAndTimes(parsed.data);
  } catch {
    return adminErrorResponse('Invalid vaccination slot times payload.', 400);
  }
  if (!dateTimes.ok) return adminErrorResponse(dateTimes.error, 400);

  const existingRows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `vaccination_slots?vaccination_service_id=eq.${encodeURIComponent(
      vaccinationServiceId
    )}&slot_date=eq.${encodeURIComponent(dateTimes.slotDate)}&select=slot_time`,
  }).catch(() => []);
  const existingSet = new Set(
    (Array.isArray(existingRows) ? existingRows : []).map((r) => String(r.slot_time).toLowerCase())
  );
  const newTimes = dateTimes.cleanTimes.filter((t) => !existingSet.has(t.toLowerCase()));
  if (newTimes.length === 0) {
    return adminErrorResponse('All selected time slots already exist for this vaccine on that date.', 409);
  }

  try {
    const inserted = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: 'vaccination_slots',
      method: 'POST',
      prefer: 'return=representation',
      body: newTimes.map((slotTime) => ({
        vaccination_service_id: vaccinationServiceId,
        doctor_id: doctorId,
        slot_date: dateTimes.slotDate,
        slot_time: slotTime,
        is_booked: false,
      })),
    });
    const rows = Array.isArray(inserted) ? inserted : [inserted];
    return adminJsonResponse(
      {
        ok: true,
        slots: rows.map(serializeVaccinationSlotRow),
        skippedCount: dateTimes.cleanTimes.length - newTimes.length,
      },
      201
    );
  } catch (err) {
    return adminErrorResponse(err.message, err.status === 409 || err.code === '23505' ? 409 : err.status || 502);
  }
}

async function handleAdminDeleteVaccinationSlot(slotId, env) {
  if (!UUID_REGEX.test(slotId)) return adminErrorResponse('Invalid vaccination slot ID.', 400);
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `vaccination_slots?id=eq.${encodeURIComponent(slotId)}&select=id,is_booked&limit=1`,
  }).catch(() => []);
  const slot = Array.isArray(rows) ? rows[0] : null;
  if (!slot) return adminErrorResponse('Vaccination slot not found.', 404);
  if (slot.is_booked) {
    return adminErrorResponse('Cannot delete a vaccination slot that is already booked by a patient.', 409);
  }

  await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `vaccination_slots?id=eq.${encodeURIComponent(slotId)}`,
    method: 'DELETE',
  });
  return adminJsonResponse({ ok: true, deletedId: slotId });
}

async function handleAdminUpdateVaccinationBooking(bookingId, request, env, session) {
  if (!UUID_REGEX.test(bookingId)) {
    return adminErrorResponse('Invalid vaccination booking ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 16 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const patch = {};
  if (parsed.data.bookingStatus !== undefined) {
    const cleanStatus = String(parsed.data.bookingStatus || '').trim();
    if (!['confirmed', 'completed', 'cancelled'].includes(cleanStatus)) {
      return adminErrorResponse('Invalid booking status.', 400);
    }
    patch.booking_status = cleanStatus;
    if (cleanStatus === 'completed') {
      patch.verified_at = new Date().toISOString();
      patch.verified_by = session.admin.email;
    }
  }
  if (parsed.data.paymentStatus !== undefined) {
    const cleanPay = String(parsed.data.paymentStatus || '').trim();
    if (!['pending', 'paid', 'failed'].includes(cleanPay)) {
      return adminErrorResponse('Invalid payment status.', 400);
    }
    patch.payment_status = cleanPay;
  }

  if (Object.keys(patch).length === 0) {
    return adminErrorResponse('Please provide a valid vaccination booking update.', 400);
  }

  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `vaccination_bookings?id=eq.${encodeURIComponent(bookingId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    const row = Array.isArray(updated) ? updated[0] : updated;
    if (!row) return adminErrorResponse('Vaccination booking not found.', 404);
    return adminJsonResponse({ ok: true, booking: serializeVaccinationBookingRow(row) });
  } catch (err) {
    return adminErrorResponse(err.message || 'Unable to update vaccination booking.', err.status || 502);
  }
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

  const response = await dispatchAuthenticatedAdminRequest({
    pathname,
    method,
    request,
    db,
    env,
    session,
  });

  if (method !== 'GET' && method !== 'HEAD' && response.status < 400) {
    if (
      pathname.startsWith('/api/admin/categories') ||
      pathname.startsWith('/api/admin/products')
    ) {
      invalidateCatalogCaches();
    } else if (
      pathname.startsWith('/api/admin/doctors') ||
      pathname.startsWith('/api/admin/lab-tests') ||
      pathname.startsWith('/api/admin/physiotherapy') ||
      pathname.startsWith('/api/admin/vaccination')
    ) {
      invalidateServicesCaches();
    }
    await recordSecurityAuditLog(db, {
      actorType: 'admin',
      actorId: session.admin.id,
      actorEmail: session.admin.email,
      action: `admin_${method.toLowerCase()}`,
      targetType: 'admin_api',
      targetId: pathname.slice(0, 120),
      ipAddress: getClientIp(request),
      metadata: { status: response.status },
    });
  }

  return response;
}

async function dispatchAuthenticatedAdminRequest({ pathname, method, request, db, env, session }) {

  if (pathname === '/api/admin/overview' && method === 'GET') {
    const reqUrl = new URL(request.url);
    if (reqUrl.searchParams.get('countsOnly') === '1') {
      return handleAdminCountsOverview(env, session, db);
    }
    return handleAdminOverview(env, session, db, request);
  }

  if (pathname.startsWith('/api/admin/list/') && method === 'GET') {
    const resource = pathname.slice('/api/admin/list/'.length).replace(/\/+$/, '');
    return handleAdminPaginatedList(resource, request, db, env);
  }

  if (pathname.startsWith('/api/admin/options/') && method === 'GET') {
    const resource = pathname.slice('/api/admin/options/'.length).replace(/\/+$/, '');
    return handleAdminPickerOptions(resource, request, db, env);
  }

  if (pathname === '/api/admin/health/deep' && method === 'POST') {
    return handleAdminDeepDiagnostics(request, env);
  }

  if (pathname === '/api/admin/categories' && method === 'POST') {
    return handleAdminCreateCategory(request, env);
  }

  if (
    pathname.startsWith('/api/admin/categories/') &&
    pathname.endsWith('/image') &&
    method === 'DELETE'
  ) {
    const categoryId = pathname.slice('/api/admin/categories/'.length, -'/image'.length);
    return handleAdminDeleteCategoryImage(categoryId, env);
  }

  if (pathname.startsWith('/api/admin/categories/') && method === 'PATCH') {
    const categoryId = pathname.slice('/api/admin/categories/'.length);
    return handleAdminUpdateCategory(categoryId, request, env);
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

  if (pathname === '/api/admin/doctors' && method === 'POST') {
    return handleAdminCreateDoctor(request, env);
  }

  if (pathname === '/api/admin/doctors/slots' && method === 'POST') {
    return handleAdminAddDoctorSlots(request, env);
  }

  if (pathname.startsWith('/api/admin/doctors/slots/') && method === 'DELETE') {
    const slotId = pathname.slice('/api/admin/doctors/slots/'.length);
    return handleAdminDeleteDoctorSlot(slotId, env);
  }

  if (pathname.startsWith('/api/admin/doctors/') && method === 'DELETE') {
    const doctorId = pathname.slice('/api/admin/doctors/'.length);
    return handleAdminDeleteDoctor(doctorId, env);
  }

  if (pathname === '/api/admin/lab-tests' && method === 'POST') {
    return handleAdminCreateLabTest(request, env);
  }

  if (pathname === '/api/admin/lab-tests/slots' && method === 'POST') {
    return handleAdminAddLabSlots(request, env);
  }

  if (pathname.startsWith('/api/admin/lab-tests/slots/') && method === 'DELETE') {
    const slotId = pathname.slice('/api/admin/lab-tests/slots/'.length);
    return handleAdminDeleteLabSlot(slotId, env);
  }

  if (pathname.startsWith('/api/admin/lab-tests/') && method === 'DELETE') {
    const testId = pathname.slice('/api/admin/lab-tests/'.length);
    return handleAdminDeleteLabTest(testId, env);
  }

  if (pathname === '/api/admin/physiotherapy' && method === 'POST') {
    return handleAdminCreatePhysioService(request, env);
  }

  if (pathname === '/api/admin/physiotherapy/slots' && method === 'POST') {
    return handleAdminAddPhysioSlots(request, env);
  }

  if (pathname.startsWith('/api/admin/physiotherapy/slots/') && method === 'DELETE') {
    const slotId = pathname.slice('/api/admin/physiotherapy/slots/'.length);
    return handleAdminDeletePhysioSlot(slotId, env);
  }

  if (pathname.startsWith('/api/admin/physiotherapy/bookings/') && method === 'PATCH') {
    const bookingId = pathname.slice('/api/admin/physiotherapy/bookings/'.length);
    return handleAdminUpdatePhysioBooking(bookingId, request, env, session);
  }

  if (pathname.startsWith('/api/admin/physiotherapy/') && method === 'PATCH') {
    const serviceId = pathname.slice('/api/admin/physiotherapy/'.length);
    return handleAdminUpdatePhysioService(serviceId, request, env);
  }

  if (pathname.startsWith('/api/admin/physiotherapy/') && method === 'DELETE') {
    const serviceId = pathname.slice('/api/admin/physiotherapy/'.length);
    return handleAdminDeletePhysioService(serviceId, env);
  }

  if (pathname === '/api/admin/vaccination' && method === 'POST') {
    return handleAdminCreateVaccinationService(request, env);
  }

  if (pathname === '/api/admin/vaccination/slots' && method === 'POST') {
    return handleAdminAddVaccinationSlots(request, env);
  }

  if (pathname.startsWith('/api/admin/vaccination/slots/') && method === 'DELETE') {
    const slotId = pathname.slice('/api/admin/vaccination/slots/'.length);
    return handleAdminDeleteVaccinationSlot(slotId, env);
  }

  if (pathname.startsWith('/api/admin/vaccination/bookings/') && method === 'PATCH') {
    const bookingId = pathname.slice('/api/admin/vaccination/bookings/'.length);
    return handleAdminUpdateVaccinationBooking(bookingId, request, env, session);
  }

  if (pathname.startsWith('/api/admin/vaccination/') && method === 'PATCH') {
    const serviceId = pathname.slice('/api/admin/vaccination/'.length);
    return handleAdminUpdateVaccinationService(serviceId, request, env);
  }

  if (pathname.startsWith('/api/admin/vaccination/') && method === 'DELETE') {
    const serviceId = pathname.slice('/api/admin/vaccination/'.length);
    return handleAdminDeleteVaccinationService(serviceId, env);
  }

  if (pathname.startsWith('/api/admin/prescriptions/') && pathname.endsWith('/image') && method === 'GET') {
    const prescriptionId = pathname.slice('/api/admin/prescriptions/'.length, -'/image'.length);
    return handleAdminGetPrescriptionImage(prescriptionId, env);
  }

  if (pathname.startsWith('/api/admin/prescriptions/') && method === 'PATCH') {
    const prescriptionId = pathname.slice('/api/admin/prescriptions/'.length);
    return handleAdminUpdatePrescription(prescriptionId, request, env, session);
  }

  if (pathname.startsWith('/api/admin/prescriptions/') && method === 'DELETE') {
    const prescriptionId = pathname.slice('/api/admin/prescriptions/'.length);
    return handleAdminDeletePrescription(prescriptionId, env);
  }

  if (pathname === '/api/admin/delivery-staff' && method === 'POST') {
    return handleAdminAssignDeliveryStaff(request, db, env, session);
  }

  if (pathname.startsWith('/api/admin/delivery-staff/') && method === 'PATCH') {
    const staffId = pathname.slice('/api/admin/delivery-staff/'.length);
    return handleAdminUpdateDeliveryStaff(staffId, request, env);
  }

  if (pathname.startsWith('/api/admin/delivery-staff/') && method === 'DELETE') {
    const staffId = pathname.slice('/api/admin/delivery-staff/'.length);
    return handleAdminDeleteDeliveryStaff(staffId, env);
  }

  if (pathname.startsWith('/api/admin/orders/') && pathname.endsWith('/delivery') && method === 'PATCH') {
    const orderId = pathname.slice('/api/admin/orders/'.length, -'/delivery'.length);
    return handleAdminUpdateOrderDelivery(orderId, request, env, db, session);
  }

  return adminErrorResponse('Admin API endpoint not found.', 404);
}

async function handleAdminGetPrescriptionImage(prescriptionId, env) {
  if (!UUID_REGEX.test(prescriptionId)) {
    return adminErrorResponse('Invalid prescription ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `prescriptions?id=eq.${encodeURIComponent(prescriptionId)}&select=id,image_bucket,image_path&limit=1`,
  }).catch(() => []);
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) {
    return adminErrorResponse('Prescription not found.', 404);
  }

  try {
    const obj = await fetchObjectFromSupabaseBucket({
      url: cfg.url,
      secretKey: cfg.secretKey,
      bucket: row.image_bucket || SUPABASE_PRESCRIPTIONS_BUCKET,
      objectPath: row.image_path,
    });
    const headers = new Headers(buildPrivateImageHeaders(obj.contentType));
    applyAdminSecurityHeaders(headers);
    return new Response(obj.body, { status: 200, headers });
  } catch (err) {
    return adminErrorResponse(err.message || 'Unable to load prescription image.', err.status || 502);
  }
}

async function handleAdminUpdatePrescription(prescriptionId, request, env, session) {
  if (!UUID_REGEX.test(prescriptionId)) {
    return adminErrorResponse('Invalid prescription ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 32 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const allowedStatuses = new Set(['submitted', 'under_review', 'approved', 'ready', 'completed', 'rejected']);
  const nextStatus = typeof parsed.data.status === 'string' ? parsed.data.status.trim() : '';
  if (!allowedStatuses.has(nextStatus)) {
    return adminErrorResponse('Please select a valid prescription status.', 400);
  }

  let quotedTotal = null;
  if (
    parsed.data.quotedTotalInr !== undefined &&
    parsed.data.quotedTotalInr !== null &&
    String(parsed.data.quotedTotalInr).trim() !== ''
  ) {
    const num = Number(parsed.data.quotedTotalInr);
    if (!Number.isFinite(num) || num < 0) {
      return adminErrorResponse('Quoted amount must be 0 or greater.', 400);
    }
    quotedTotal = Number(num.toFixed(2));
  }

  const adminNotes =
    typeof parsed.data.adminNotes === 'string' ? parsed.data.adminNotes.trim().slice(0, 500) : '';

  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `prescriptions?id=eq.${encodeURIComponent(prescriptionId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        status: nextStatus,
        admin_notes: adminNotes,
        quoted_total_inr: quotedTotal,
        reviewed_by: session.admin.email,
        reviewed_at: new Date().toISOString(),
      },
    });
    const row = Array.isArray(updated) ? updated[0] : updated;
    if (!row) return adminErrorResponse('Prescription not found.', 404);
    return adminJsonResponse({ ok: true, prescription: serializePrescriptionRow(row) });
  } catch (err) {
    return adminErrorResponse(err.message || 'Unable to update prescription.', err.status || 502);
  }
}

async function handleAdminDeletePrescription(prescriptionId, env) {
  if (!UUID_REGEX.test(prescriptionId)) {
    return adminErrorResponse('Invalid prescription ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const rows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `prescriptions?id=eq.${encodeURIComponent(prescriptionId)}&select=id,image_bucket,image_path&limit=1`,
  }).catch(() => []);
  const existing = Array.isArray(rows) ? rows[0] : null;
  if (!existing) return adminErrorResponse('Prescription not found.', 404);

  try {
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `prescriptions?id=eq.${encodeURIComponent(prescriptionId)}`,
      method: 'DELETE',
    });
  } catch (err) {
    return adminErrorResponse(err.message || 'Unable to delete prescription.', err.status || 502);
  }

  if (existing.image_path) {
    await deleteImageFromSupabaseBucket({
      url: cfg.url,
      secretKey: cfg.secretKey,
      bucket: existing.image_bucket || SUPABASE_PRESCRIPTIONS_BUCKET,
      objectPath: existing.image_path,
    });
  }
  return adminJsonResponse({ ok: true, deletedId: prescriptionId });
}

async function handleAdminAssignDeliveryStaff(request, db, env, session) {
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 16 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const requestedUserId = typeof parsed.data.userId === 'string' ? parsed.data.userId.trim() : '';
  let d1User = null;
  if (db && requestedUserId) {
    d1User = await db
      .prepare('SELECT id, full_name, email, phone FROM users WHERE id = ? LIMIT 1')
      .bind(requestedUserId)
      .first()
      .catch(() => null);
  }

  const cleanEmail = normalizeEmail(d1User?.email || parsed.data.email || '');
  if (!isValidEmail(cleanEmail)) {
    return adminErrorResponse('Please enter a valid user email address.', 400);
  }

  if (db && !d1User) {
    d1User = await db
      .prepare('SELECT id, full_name, email, phone FROM users WHERE email = ? LIMIT 1')
      .bind(cleanEmail)
      .first()
      .catch(() => null);
  }

  const fullName =
    normalizeFullName(parsed.data.fullName || d1User?.full_name || '').slice(0, 100) || cleanEmail.split('@')[0];
  const phone = normalizePhone(parsed.data.phone || d1User?.phone || '') || '';
  const role =
    parsed.data.role === 'clinic_staff' || parsed.data.role === 'manager'
      ? parsed.data.role
      : 'delivery_partner';
  const notes = typeof parsed.data.notes === 'string' ? parsed.data.notes.trim().slice(0, 240) : '';

  try {
    const existingRows = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `delivery_staff?email=eq.${encodeURIComponent(cleanEmail)}&limit=1`,
    }).catch(() => []);
    const existing = Array.isArray(existingRows) ? existingRows[0] : null;

    const payload = {
      user_id: d1User?.id || existing?.user_id || '',
      email: cleanEmail,
      full_name: fullName,
      phone,
      role,
      can_scan_qr: true,
      is_active: true,
      assigned_by: session.admin.email,
      notes,
    };

    let saved;
    if (existing?.id) {
      const updated = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `delivery_staff?id=eq.${encodeURIComponent(existing.id)}`,
        method: 'PATCH',
        prefer: 'return=representation',
        body: payload,
      });
      saved = Array.isArray(updated) ? updated[0] : updated;
    } else {
      const inserted = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: 'delivery_staff',
        method: 'POST',
        prefer: 'return=representation',
        body: payload,
      });
      saved = Array.isArray(inserted) ? inserted[0] : inserted;
    }

    return adminJsonResponse({ ok: true, staff: serializeDeliveryStaffRow(saved) }, existing ? 200 : 201);
  } catch (err) {
    if (isMissingRelationError(err)) {
      return adminErrorResponse(
        'Delivery staff database table is not initialized yet. Run the latest SQL migration first.',
        503
      );
    }
    return adminErrorResponse(err.message || 'Unable to assign delivery staff.', err.status || 502);
  }
}

async function handleAdminUpdateDeliveryStaff(staffId, request, env) {
  if (!UUID_REGEX.test(staffId)) {
    return adminErrorResponse('Invalid staff assignment ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 16 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const patch = {};
  if (parsed.data.isActive !== undefined) patch.is_active = parseBooleanInput(parsed.data.isActive, true);
  if (parsed.data.canScanQr !== undefined) patch.can_scan_qr = parseBooleanInput(parsed.data.canScanQr, true);
  if (
    parsed.data.role === 'delivery_partner' ||
    parsed.data.role === 'clinic_staff' ||
    parsed.data.role === 'manager'
  ) {
    patch.role = parsed.data.role;
  }
  if (typeof parsed.data.notes === 'string') {
    patch.notes = parsed.data.notes.trim().slice(0, 240);
  }

  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `delivery_staff?id=eq.${encodeURIComponent(staffId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    const row = Array.isArray(updated) ? updated[0] : updated;
    if (!row) return adminErrorResponse('Delivery staff record not found.', 404);
    return adminJsonResponse({ ok: true, staff: serializeDeliveryStaffRow(row) });
  } catch (err) {
    return adminErrorResponse(err.message || 'Unable to update delivery staff.', err.status || 502);
  }
}

async function handleAdminDeleteDeliveryStaff(staffId, env) {
  if (!UUID_REGEX.test(staffId)) {
    return adminErrorResponse('Invalid staff assignment ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  try {
    await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `delivery_staff?id=eq.${encodeURIComponent(staffId)}`,
      method: 'DELETE',
    });
    return adminJsonResponse({ ok: true, deletedId: staffId });
  } catch (err) {
    return adminErrorResponse(err.message || 'Unable to remove delivery staff assignment.', err.status || 502);
  }
}

async function handleAdminUpdateOrderDelivery(orderId, request, env, db = null, session = null) {
  if (!UUID_REGEX.test(orderId)) {
    return adminErrorResponse('Invalid order ID.', 400);
  }
  const writeCheck = requireSupabaseWriteAccess(env);
  if (!writeCheck.ok) return writeCheck.response;
  const { cfg } = writeCheck;

  const parsed = await parseJsonBody(request, 16 * 1024);
  if (!parsed.ok) return adminErrorResponse(parsed.error, parsed.status);

  const existingRows = await supabaseRestRequest({
    url: cfg.url,
    apiKey: cfg.secretKey,
    path: `orders?id=eq.${encodeURIComponent(orderId)}&select=id,order_status,fulfillment_type,assigned_delivery_email,assigned_delivery_name&limit=1`,
  }).catch(() => null);
  const existingOrder = Array.isArray(existingRows) ? existingRows[0] : null;
  if (Array.isArray(existingRows) && !existingOrder) {
    return adminErrorResponse('Order not found.', 404);
  }

  const allowedStatuses = new Set([
    'placed',
    'confirmed',
    'ready_for_pickup',
    'out_for_delivery',
    'completed',
    'cancelled',
  ]);
  const hasExplicitStatus =
    typeof parsed.data.orderStatus === 'string' && allowedStatuses.has(parsed.data.orderStatus);
  const explicitOrderStatus = hasExplicitStatus ? parsed.data.orderStatus : '';
  const patch = {};
  if (hasExplicitStatus) {
    patch.order_status = explicitOrderStatus;
  }

  let matchedD1User = null;
  const requestedUserId =
    typeof parsed.data.assignedDeliveryUserId === 'string' ? parsed.data.assignedDeliveryUserId.trim() : '';
  if (requestedUserId && db) {
    matchedD1User = await db
      .prepare('SELECT id, full_name, email, phone FROM users WHERE id = ? LIMIT 1')
      .bind(requestedUserId)
      .first()
      .catch(() => null);
    if (!matchedD1User) {
      return adminErrorResponse('Selected user was not found.', 404);
    }
    patch.assigned_delivery_email = normalizeEmail(matchedD1User.email);
    patch.assigned_delivery_name = normalizeFullName(matchedD1User.full_name).slice(0, 100);
  } else if (parsed.data.assignedDeliveryEmail !== undefined) {
    const cleanEmail = parsed.data.assignedDeliveryEmail
      ? normalizeEmail(parsed.data.assignedDeliveryEmail)
      : '';
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      return adminErrorResponse('Invalid delivery assignee email.', 400);
    }
    patch.assigned_delivery_email = cleanEmail;
    patch.assigned_delivery_name =
      typeof parsed.data.assignedDeliveryName === 'string'
        ? parsed.data.assignedDeliveryName.trim().slice(0, 100)
        : '';
  }

  const isTerminalOrder =
    existingOrder?.order_status === 'completed' || existingOrder?.order_status === 'cancelled';
  if (patch.assigned_delivery_email) {
    if (
      !isTerminalOrder &&
      (!hasExplicitStatus ||
        explicitOrderStatus === 'placed' ||
        explicitOrderStatus === 'confirmed' ||
        explicitOrderStatus === 'ready_for_pickup')
    ) {
      patch.order_status = 'out_for_delivery';
    }
  } else if (patch.assigned_delivery_email === '' && !hasExplicitStatus) {
    if (existingOrder?.order_status === 'out_for_delivery') {
      patch.order_status = 'confirmed';
    }
  }

  if (Object.keys(patch).length === 0) {
    return adminErrorResponse('No valid delivery updates provided.', 400);
  }

  // Ensure the selected partner also has active QR scanner permission when assigned to an order
  if (patch.assigned_delivery_email) {
    try {
      const existingStaffRows = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `delivery_staff?email=eq.${encodeURIComponent(patch.assigned_delivery_email)}&limit=1`,
      }).catch(() => []);
      const existingStaff = Array.isArray(existingStaffRows) ? existingStaffRows[0] : null;
      if (!existingStaff) {
        await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.secretKey,
          path: 'delivery_staff',
          method: 'POST',
          body: {
            user_id: matchedD1User?.id || '',
            email: patch.assigned_delivery_email,
            full_name:
              patch.assigned_delivery_name ||
              normalizeFullName(matchedD1User?.full_name || '') ||
              patch.assigned_delivery_email.split('@')[0],
            phone: normalizePhone(matchedD1User?.phone || '') || '',
            role: 'delivery_partner',
            can_scan_qr: true,
            is_active: true,
            assigned_by: session?.admin?.email || 'admin',
            notes: 'Assigned via Order delivery partner picker',
          },
        });
      } else if (!existingStaff.is_active || !existingStaff.can_scan_qr) {
        await supabaseRestRequest({
          url: cfg.url,
          apiKey: cfg.secretKey,
          path: `delivery_staff?id=eq.${encodeURIComponent(existingStaff.id)}`,
          method: 'PATCH',
          body: { is_active: true, can_scan_qr: true },
        });
      }
    } catch {
      // Non-fatal if delivery_staff table has not been initialized yet
    }
  }

  const origin = resolvePublicOrigin(request);

  try {
    const updated = await supabaseRestRequest({
      url: cfg.url,
      apiKey: cfg.secretKey,
      path: `orders?id=eq.${encodeURIComponent(orderId)}`,
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch,
    });
    const row = Array.isArray(updated) ? updated[0] : updated;
    if (!row) return adminErrorResponse('Order not found.', 404);
    const enriched = await attachOrderQrPasses(row, origin, env);
    return adminJsonResponse({ ok: true, order: enriched });
  } catch (err) {
    if (isMissingColumnError(err) && patch.order_status) {
      const updated = await supabaseRestRequest({
        url: cfg.url,
        apiKey: cfg.secretKey,
        path: `orders?id=eq.${encodeURIComponent(orderId)}`,
        method: 'PATCH',
        prefer: 'return=representation',
        body: { order_status: patch.order_status },
      });
      const row = Array.isArray(updated) ? updated[0] : updated;
      if (!row) return adminErrorResponse('Order not found.', 404);
      const enriched = await attachOrderQrPasses(row, origin, env);
      return adminJsonResponse({ ok: true, order: enriched });
    }
    return adminErrorResponse(err.message || 'Unable to update order delivery.', err.status || 502);
  }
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
    applyAdminSecurityHeaders(headers, { request });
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
    applyAdminSecurityHeaders(headers, { request, isHtml: true });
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
  applyAdminSecurityHeaders(headers, { request, isHtml: true });
  if (staleCookie && !session) {
    headers.set('Set-Cookie', buildAdminSessionCookie('', { request, clear: true }));
  }
  return new Response('<!doctype html><html><body>Medicsys Admin Portal</body></html>', {
    status: 200,
    headers,
  });
}
